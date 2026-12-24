import json
import tempfile
import unittest
from pathlib import Path
from src.monitor import (read_verified_csv, snapshot, trend_cm, classification,
                         generate_preview_email, normalized_time)


class TestMonitorOffline(unittest.TestCase):
    def setUp(self):
        self.fixture = Path(__file__).resolve().parents[1] / "samples" / "gv_20261118_historico.csv"

    def test_historical_is_not_current(self):
        result = snapshot(read_verified_csv(self.fixture), generation_time="2026-11-18T16:00:00-03:00")
        self.assertIsNone(result["current"])
        self.assertEqual(result["mode"], "historical_reference")
        self.assertEqual(result["historical_reference"]["level_cm"], 270)
        self.assertEqual(result["forecast"]["status"], "not_validated")
        self.assertIsNone(result["forecast"]["probabilities"])
        self.assertTrue(result["health"]["stale"])

    def test_timezone_is_utc(self):
        entries = read_verified_csv(self.fixture)
        self.assertEqual(entries[0]["observed_at_utc"], "2026-11-18T16:15:00Z")

    def test_duplicate_same_value_collapses(self):
        row = self.fixture.read_text(encoding="utf-8").splitlines()[1]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "observ.csv"
            p.write_text("station_code,observed_at,level_cm,source\n" + row + "\n" + row + "\n", encoding="utf-8")
            self.assertEqual(len(read_verified_csv(p)), 1)

    def test_conflicting_duplicate_fails_closed(self):
        lines = self.fixture.read_text(encoding="utf-8").splitlines()
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "observ.csv"
            p.write_text("\n".join(lines + [lines[1].replace(",270,", ",271,")]) + "\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                read_verified_csv(p)

    def test_bad_timezone_rejected(self):
        with self.assertRaises(ValueError):
            normalized_time("2026-11-18T13:15:00")

    def test_not_enough_history_for_trend(self):
        self.assertEqual(trend_cm(read_verified_csv(self.fixture))["status"], "insufficient_data")

    def test_thresholds_unverified_fail_closed(self):
        thresholds = {"verified": False, "attention_cm": 300, "alert_cm": 320, "flood_cm": 360}
        self.assertEqual(classification(360, thresholds), "A CALIBRAR")

    def test_reference_not_comparable(self):
        result = snapshot(read_verified_csv(self.fixture), generation_time="2026-11-18T16:00:00-03:00")
        self.assertIsNone(result["reference_conversion"]["distance_cm"])
        self.assertIsNone(result["reference_conversion"]["residential_height_m"])

    def test_preview_not_sent_and_no_probabilities(self):
        result = snapshot(read_verified_csv(self.fixture), generation_time="2026-11-18T16:00:00-03:00")
        html = generate_preview_email(result)
        self.assertIn("DEMONSTRAÇÃO OFFLINE", html)
        self.assertIn("Nenhuma mensagem foi enviada", html)
        self.assertIn("13:15 BRT", html)
        self.assertNotIn("% de subida", html)

    def test_always_unknown_current_even_with_two_past_points(self):
        history = read_verified_csv(self.fixture)
        copy = dict(history[0], observed_at_utc="2026-11-18T18:15:00Z", level_cm=271)
        result = snapshot(history + [copy], generation_time="2026-11-18T16:00:00-03:00")
        self.assertIsNone(result["current"])
        self.assertEqual(result["trend"]["status"], "not_operational")


if __name__ == "__main__":
    unittest.main()
