"""Provas deterministicas do P-B01; sem trafego de rede."""
import io
import json
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.collector import (Contract, Staging, parse_ana_xml, source_url, fetch_ana,
                           run_once, BadPayload, SOURCE, STATION)

UTC = timezone.utc
NOW = datetime(2026, 11, 18, 18, 38, 28, tzinfo=UTC)
BASE = Path(__file__).resolve().parents[1]
XML = (BASE / "samples" / "ana_legacy_public_two_rows.xml").read_bytes()


class FakeResponse:
    def __init__(self, content=XML, ctype="text/xml; charset=utf-8"):
        self.headers = {"Content-Type": ctype}
        self.content = content
    def read(self, amount):
        return self.content[:amount]
    def __enter__(self):
        return self
    def __exit__(self, *_):
        return False


class TestParser(unittest.TestCase):
    def test_two_real_observations_staging_only(self):
        rows = parse_ana_xml(XML, NOW)
        self.assertEqual([x["raw_nivel"] for x in rows], ["270.00", "272.00"])
        self.assertEqual(rows[0]["station_code_ana"], STATION)
        self.assertEqual(rows[1]["observed_at_raw"], "2026-11-18 15:15:00")
        self.assertIsNone(rows[1]["observed_at_utc"])
        self.assertIsNone(rows[1]["level_cm"])
        self.assertEqual(rows[1]["fetched_at_utc"], "2026-11-18T18:38:28Z")
        self.assertIn("TIMEZONE_UNVERIFIED", rows[1]["quality"])
        self.assertIn("UNIT_UNVERIFIED", rows[1]["quality"])
        self.assertFalse(rows[1]["publication_allowed"])

    def test_null_level_not_forced_to_zero(self):
        xml = XML.replace(b"<Nivel>272.00</Nivel>", b"<Nivel/>")
        rows = parse_ana_xml(xml, NOW)
        self.assertEqual(rows[1]["raw_nivel"], None)
        self.assertIn("EMPTY", rows[1]["quality"])

    def test_out_of_order_sorted(self):
        self.assertEqual(parse_ana_xml(XML, NOW)[0]["raw_nivel"], "270.00")

    def test_bad_station_blocked(self):
        with self.assertRaises(BadPayload):
            parse_ana_xml(XML.replace(b"56850000", b"56850001"), NOW)

    def test_dtd_blocked(self):
        with self.assertRaises(BadPayload):
            parse_ana_xml(b"<!DOCTYPE x [<!ENTITY e SYSTEM 'file:///secret'>]><x/>", NOW)

    def test_malformed_xml_blocked(self):
        with self.assertRaises(BadPayload):
            parse_ana_xml(b"<x", NOW)

    def test_nan_blocked(self):
        with self.assertRaises(BadPayload):
            parse_ana_xml(XML.replace(b"<Nivel>272.00</Nivel>", b"<Nivel>NaN</Nivel>"), NOW)

    def test_explicit_unit_timezone_can_be_normalized_but_still_hold(self):
        rows = parse_ana_xml(XML, NOW, Contract(
            timezone_confirmed=True, observed_timezone="America/Sao_Paulo",
            level_unit_cm_confirmed=True))
        self.assertEqual(rows[1]["observed_at_utc"], "2026-11-18T18:15:00Z")
        self.assertEqual(rows[1]["level_cm"], "272.00")
        self.assertFalse(rows[1]["publication_allowed"])

    def test_future_sensor_rejected(self):
        with self.assertRaises(BadPayload):
            parse_ana_xml(XML.replace(b"2026-11-18 15:15:00", b"2026-11-19 15:15:00"),
                          NOW, Contract(True, True, "America/Sao_Paulo"))

    def test_two_days_maximum(self):
        with self.assertRaises(ValueError):
            source_url(STATION, "2026-11-15", "2026-11-18")


class TestStorage(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "staging.sqlite3"
        self.db = Staging(self.path)
    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def test_insert_readback_and_idempotent_replay(self):
        rows = parse_ana_xml(XML, NOW)
        a = self.db.ingest(rows, XML, NOW)
        b = self.db.ingest(rows, XML, NOW)
        self.assertEqual((a["inserted"], b["inserted"], b["duplicates"]), (2, 0, 2))
        self.assertEqual(self.db.db.execute("SELECT COUNT(*) FROM observations").fetchone()[0], 2)
        self.assertEqual(self.db.db.execute("SELECT COUNT(*) FROM audit WHERE event='DUPLICATE'").fetchone()[0], 2)

    def test_conflict_retains_original_with_audit(self):
        self.db.ingest(parse_ana_xml(XML, NOW), XML, NOW)
        conflicting = XML.replace(b"<Nivel>272.00</Nivel>", b"<Nivel>999.00</Nivel>")
        result = self.db.ingest(parse_ana_xml(conflicting, NOW), conflicting, NOW)
        self.assertEqual(result["conflicts"], 1)
        row = self.db.db.execute("SELECT raw_nivel FROM observations WHERE observed_at_raw='2026-11-18 15:15:00'").fetchone()
        self.assertEqual(row["raw_nivel"], "272.00")
        self.assertEqual(self.db.db.execute("SELECT COUNT(*) FROM audit WHERE event='CONFLICT'").fetchone()[0], 1)

    def test_null_not_written_as_measurement(self):
        xml = XML.replace(b"<Nivel>272.00</Nivel>", b"<Nivel/>")
        stat = self.db.ingest(parse_ana_xml(xml, NOW), xml, NOW)
        self.assertEqual((stat["inserted"], stat["empty"]), (1, 1))

    def test_restart_reopens_same_history_and_hash(self):
        stat = self.db.ingest(parse_ana_xml(XML, NOW), XML, NOW)
        self.db.close()
        self.db = Staging(self.path)
        row = self.db.db.execute("SELECT payload_sha256 FROM observations LIMIT 1").fetchone()
        self.assertEqual(row["payload_sha256"], stat["sha256"])
        self.assertEqual(len(self.db.snapshot(NOW)["staging_observations"]), 2)

    def test_stale_never_current(self):
        self.db.ingest(parse_ana_xml(XML, NOW), XML, NOW)
        snap = self.db.snapshot(NOW + timedelta(days=30))
        self.assertEqual(snap["schema"], "monitor-rio-doce.snapshot.v1")
        self.assertTrue(snap["health"]["stale"])
        self.assertTrue(all(x["stale"] for x in snap["staging_observations"]))
        self.assertIsNone(snap["current"])
        self.assertEqual(snap["history"], [])
        self.assertFalse(snap["publication_allowed"])


class TestNetwork(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Staging(Path(self.temp.name) / "cache.sqlite3")
        self.url = source_url(STATION, "2026-11-17", "2026-11-18")
    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def test_valid_request_timeout_and_content_type(self):
        calls = []
        def opener(req, timeout):
            calls.append((req.full_url, timeout))
            return FakeResponse()
        data = fetch_ana(self.url, opener=opener, sleeper=lambda _: None)
        self.assertEqual(data, XML)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][1], 10)

    def test_network_down_two_attempts_and_stale_fallback(self):
        result = run_once(self.db, now=NOW, opener=lambda *_a, **_kw: FakeResponse(), sleeper=lambda _: None)
        self.assertEqual(result["status"], "STAGED")
        calls = []
        def bad(*_args, **_kwargs):
            calls.append(1)
            raise urllib.error.URLError("sensitive-secret-should-not-be-logged")
        fail = run_once(self.db, now=NOW + timedelta(minutes=31), opener=bad, sleeper=lambda _: None)
        self.assertEqual(fail["status"], "UPSTREAM_ERROR")
        self.assertEqual(len(calls), 2)
        self.assertEqual(len(fail["snapshot"]["staging_observations"]), 2)
        self.assertFalse(fail["snapshot"]["health"]["upstream_available"])
        self.assertTrue(fail["snapshot"]["health"]["stale"])
        self.assertNotIn("sensitive-secret", json.dumps(fail["snapshot"]))
        self.assertNotIn("sensitive-secret", str(self.db.db.execute("SELECT detail FROM audit").fetchall()))

    def test_rate_limit_read_from_cache(self):
        count = []
        def opener(*_a, **_kw):
            count.append(1)
            return FakeResponse()
        one = run_once(self.db, now=NOW, opener=opener, sleeper=lambda _: None)
        two = run_once(self.db, now=NOW + timedelta(minutes=15), opener=opener, sleeper=lambda _: None)
        self.assertEqual((one["status"], two["status"], len(count)), ("STAGED", "CACHED", 1))

    def test_auth_denied_no_retry(self):
        calls = []
        def deny(*_a, **_kw):
            calls.append(1)
            raise urllib.error.HTTPError(self.url, 403, "Forbidden", {}, None)
        result = run_once(self.db, now=NOW, opener=deny, sleeper=lambda _: None)
        self.assertEqual((result["status"], len(calls)), ("AUTH_REQUIRED", 1))

    def test_retry_429_with_retry_after(self):
        calls, delays = [], []
        def limited(*_a, **_kw):
            calls.append(1)
            if len(calls) == 1:
                raise urllib.error.HTTPError(self.url, 429, "slow", {"Retry-After": "2"}, io.BytesIO())
            return FakeResponse()
        fetch_ana(self.url, opener=limited, sleeper=delays.append)
        self.assertEqual(len(calls), 2)
        self.assertGreaterEqual(delays[0], 2)

    def test_retry_after_over_budget_does_not_retry(self):
        calls = []
        def limited(*_a, **_kw):
            calls.append(1)
            raise urllib.error.HTTPError(self.url, 429, "slow", {"Retry-After": "120"}, io.BytesIO())
        result = run_once(self.db, now=NOW, opener=limited, sleeper=lambda _: None)
        self.assertEqual(result["status"], "UPSTREAM_ERROR")
        self.assertEqual(len(calls), 1)
        self.assertTrue(result["snapshot"]["health"]["stale"])

    def test_malformed_content_type_fails_closed(self):
        result = run_once(self.db, now=NOW,
                          opener=lambda *_a, **_kw: FakeResponse(ctype="text/html"),
                          sleeper=lambda _: None)
        self.assertEqual(result["status"], "UPSTREAM_ERROR")
        self.assertEqual(result["snapshot"]["staging_observations"], [])

    def test_restart_preserves_throttle(self):
        run_once(self.db, now=NOW, opener=lambda *_a, **_kw: FakeResponse(), sleeper=lambda _: None)
        self.db.close()
        self.db = Staging(Path(self.temp.name) / "cache.sqlite3")
        calls = []
        val = run_once(self.db, now=NOW + timedelta(minutes=1),
                       opener=lambda *_a, **_kw: calls.append(1) or FakeResponse(),
                       sleeper=lambda _: None)
        self.assertEqual(val["status"], "CACHED")
        self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
