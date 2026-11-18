"""Testes de integracao com bytes genuinos P-A01 REV02. Sem nova consulta HTTP."""
import hashlib
import json
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.collector import BadPayload, SOURCE, STATION
from src.replay_g1_v2 import G1V2Staging, EXPECTED_SHA, RECORD_COUNT

DATA = Path(os.environ.get("NIVEL_RDGV_G1_DIR",
    r"G:\Meu Drive\GPT\NIVEL RDGV\evidencias\P-A01_REV02"))
XML = DATA / "ana_56850000_20261117_18_integral.xml"
MANIFEST = DATA / "capture_manifest.json"
NOW = datetime(2026, 11, 18, 21, 11, 0, tzinfo=timezone.utc)


class TestG1V2RealReplay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not XML.is_file() or not MANIFEST.is_file():
            raise unittest.SkipTest("real P-A01 REV02 unavailable: no fixture substitute")

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = Path(self.tmp.name)
        self.db_path = self.folder / "g1_v2.sqlite3"
        self.st = G1V2Staging(self.db_path, self.folder / "raw")
    def tearDown(self):
        self.st.close()
        self.tmp.cleanup()

    def replay(self):
        return self.st.ingest_integral(XML, MANIFEST, NOW)

    def test_full_integral_hash_166_not_fixture(self):
        blob = XML.read_bytes()
        self.assertEqual(len(blob), 53591)
        self.assertEqual(hashlib.sha256(blob).hexdigest().upper(), EXPECTED_SHA)
        result = self.replay()
        self.assertEqual(result["records"], RECORD_COUNT)
        self.assertEqual(result["raw_http_sha256"], EXPECTED_SHA)
        self.assertEqual(result["readback"]["capture_sha256"], EXPECTED_SHA)
        self.assertEqual(result["readback"]["capture_bytes"], 53591)
        self.assertEqual(result["readback"]["gate_violations"], 0)

    def test_498_variable_rows_source_time_and_nulls(self):
        stats = self.replay()
        self.assertEqual(stats["variable_rows"], RECORD_COUNT * 3)
        self.assertEqual(stats["inserted"], RECORD_COUNT * 3)
        self.assertEqual(self.st.db.execute("SELECT COUNT(*) FROM g1_v2_observations").fetchone()[0], 498)
        self.assertEqual(self.st.db.execute("SELECT COUNT(DISTINCT observed_at_raw) FROM g1_v2_observations").fetchone()[0], RECORD_COUNT)
        flag_count = self.st.db.execute(
            "SELECT COUNT(*) FROM g1_v2_observations WHERE observed_at_utc IS NULL "
            "AND observed_timezone IS NULL AND level_cm IS NULL AND source_quality_status IS NULL "
            "AND stale=1 AND publication_allowed=0").fetchone()[0]
        self.assertEqual(flag_count, 498)
        self.assertEqual(self.st.db.execute(
            "SELECT value_raw FROM g1_v2_observations WHERE variable='level' AND observed_at_raw=?",
            ("2026-11-18 13:15:00",)).fetchone()[0], "270.00")
        self.assertEqual(self.st.db.execute(
            "SELECT value_raw FROM g1_v2_observations WHERE variable='level' ORDER BY observed_at_raw DESC LIMIT 1"
        ).fetchone()[0], "271.00")

    def test_header_three_clocks_kept_separate(self):
        row = self.replay()["readback"]
        self.assertEqual(row["http_date_utc"], "2026-11-18T20:45:28Z")
        self.assertEqual(row["request_start_utc"], "2026-11-18T20:45:04.1558477Z")
        self.assertEqual(row["request_end_utc"], "2026-11-18T20:45:07.5821329Z")
        self.assertEqual(row["fetched_at_utc"], row["request_end_utc"])
        snap = self.st.snapshot_v1(NOW)
        self.assertIsNone(snap["staging"]["observed_at_utc"])
        self.assertIsNone(snap["staging"]["level_cm"])
        self.assertIsNone(snap["staging"]["source_quality_status"])

    def test_replay_duplicate_no_overwrite(self):
        self.replay()
        twice = self.replay()
        self.assertEqual((twice["inserted"], twice["duplicates"], twice["conflicts"]), (0, 498, 0))
        self.assertEqual(self.st.db.execute("SELECT COUNT(*) FROM g1_v2_observations").fetchone()[0], 498)

    def test_conflict_old_value_is_preserved_audited(self):
        # Divergencia preexistente hipotetica, sem adulterar bytes de origem.
        self.st.db.execute("""INSERT INTO g1_v2_observations VALUES
         (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
         (SOURCE, STATION, "2026-11-18 13:15:00", "level", "999.00",
          hashlib.sha256(json.dumps("999.00").encode("utf-8")).hexdigest().upper(),
          "PREEXISTING", "2026-11-18T20:00:00Z", None, None, None, None,
          '["UNVERIFIED"]', 1, 0))
        self.st.db.commit()
        result = self.replay()
        self.assertEqual(result["conflicts"], 1)
        row = self.st.db.execute("""SELECT value_raw FROM g1_v2_observations
            WHERE observed_at_raw=? AND variable=?""",
            ("2026-11-18 13:15:00", "level")).fetchone()
        self.assertEqual(row[0], "999.00")
        self.assertEqual(self.st.db.execute(
            "SELECT COUNT(*) FROM g1_v2_audit WHERE event='CONFLICT'").fetchone()[0], 1)

    def test_restart_reopens_unchanged_with_readback(self):
        self.replay()
        self.st.close()
        self.st = G1V2Staging(self.db_path, self.folder / "raw")
        back = self.st.readback(EXPECTED_SHA)
        self.assertEqual(back["capture_sha256"], EXPECTED_SHA)
        self.assertEqual(back["variable_rows"], 498)
        self.assertFalse(self.st.snapshot_v1(NOW)["publication_allowed"])

    def test_network_failure_stale_retains_last_data(self):
        self.replay()
        self.st.record_failure("NETWORK_ERROR", NOW + timedelta(minutes=40))
        self.st.close()
        self.st = G1V2Staging(self.db_path, self.folder / "raw")
        snap = self.st.snapshot_v1(NOW + timedelta(hours=1))
        self.assertEqual(snap["health"]["last_event"], "NETWORK_ERROR")
        self.assertTrue(snap["health"]["stale"])
        self.assertFalse(snap["health"]["upstream_available"])
        self.assertIsNone(snap["current"])
        self.assertEqual(snap["history"], [])
        self.assertEqual(snap["staging"]["record_count"], 166)
        self.assertEqual(self.st.readback(EXPECTED_SHA)["capture_sha256"], EXPECTED_SHA)

    def test_snapshot_never_publish_current(self):
        self.replay()
        snap = self.st.snapshot_v1(NOW)
        self.assertEqual(snap["mode"], "unverified_staging")
        self.assertFalse(snap["publication_allowed"])
        self.assertTrue(snap["stale"])
        self.assertEqual(snap["staging"]["source_qc"], "NOT_EXPOSED_LEGACY")
        self.assertIsNone(snap["current"])
        self.assertEqual(snap["history"], [])
        self.assertEqual(snap["forecast"]["probabilities"], None)
        self.assertNotIn("272.00", json.dumps(snap))

    def test_tampered_manifest_fails_before_write(self):
        meta = json.loads(MANIFEST.read_text(encoding="utf-8-sig"))
        meta["sha256"] = "0" * 64
        path = self.folder / "bad.json"
        path.write_text(json.dumps(meta), encoding="utf-8")
        with self.assertRaises(BadPayload):
            self.st.ingest_integral(XML, path, NOW)
        self.assertEqual(self.st.db.execute("SELECT COUNT(*) FROM g1_v2_captures").fetchone()[0], 0)

    def test_tampered_xml_fails_before_write(self):
        path = self.folder / "bad.xml"
        path.write_bytes(XML.read_bytes().replace(b"271.00", b"999.00", 1))
        with self.assertRaises(BadPayload):
            self.st.ingest_integral(path, MANIFEST, NOW)
        self.assertEqual(self.st.db.execute("SELECT COUNT(*) FROM g1_v2_captures").fetchone()[0], 0)

    def test_source_failure_preserves_brutal_payload_and_no_live_claim(self):
        stat = self.replay()
        raw_bytes = Path(stat["raw_file_path"]).read_bytes()
        self.st.record_failure("AUTH_REQUIRED", NOW + timedelta(hours=1))
        self.assertEqual(hashlib.sha256(raw_bytes).hexdigest().upper(), EXPECTED_SHA)
        self.assertTrue(self.st.snapshot_v1(NOW + timedelta(hours=1))["health"]["stale"])


if __name__ == "__main__":
    unittest.main()
