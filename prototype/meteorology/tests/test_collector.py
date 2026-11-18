"""Offline deterministic safety tests for P-F01. No HTTP calls."""
import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import collector

ANCHOR = datetime(2026, 11, 18, 19, tzinfo=timezone.utc)


def response(mm=1.0, missing_index=None):
    start = ANCHOR - timedelta(hours=169)
    stamps = [start + timedelta(hours=i) for i in range(244)]
    values = [mm] * len(stamps)
    if missing_index is not None:
        values[missing_index] = None
    return {"timezone": "GMT", "utc_offset_seconds": 0, "hourly_units": {"precipitation": "mm"},
            "hourly": {"time": [v.strftime("%Y-%m-%dT%H:%M") for v in stamps],
                       "precipitation": values},
            "latitude": -19.0, "longitude": -42.5}


class TestWeatherContract(unittest.TestCase):
    def test_points_schema_and_groups(self):
        d = collector.load_points()
        self.assertEqual(d["schema"], "rain_points.v1")
        self.assertEqual(len(d["points"]), 11)
        self.assertFalse(d["groups"]["gv_local"]["upstream"])

    def test_query_is_batched_utc_mm(self):
        d = collector.load_points()
        url = collector.url_for(d["points"], "gfs_seamless")
        self.assertIn("timezone=GMT", url)
        self.assertIn("precipitation_unit=mm", url)
        self.assertIn("past_hours=169", url)
        self.assertIn("forecast_hours=74", url)
        self.assertNotIn("apikey", url)

    def test_unknown_model_rejected(self):
        with self.assertRaises(ValueError):
            collector.url_for(collector.load_points()["points"], "invalid")

    def test_utc_naive_rejected(self):
        with self.assertRaises(ValueError):
            collector.utc_hour(datetime(2026, 11, 18))

    def test_full_windows_exact_24_72_168(self):
        windows = collector.point_windows(response(), ANCHOR)
        for hours in (24, 72, 168):
            self.assertEqual(windows[f"past_{hours}h"]["sum_mm"], float(hours))
            self.assertEqual(windows[f"past_{hours}h"]["quality"], "MODEL_COMPLETE")

    def test_forecast_all_horizons(self):
        windows = collector.point_windows(response(), ANCHOR)
        for hours in (6, 12, 24, 48, 72):
            self.assertEqual(windows[f"forecast_{hours}h"]["sum_mm"], float(hours))

    def test_missing_hour_does_not_become_zero(self):
        # Index 169 corresponds to the anchor/end of last completed hour.
        windows = collector.point_windows(response(missing_index=169), ANCHOR)
        self.assertIsNone(windows["past_24h"]["sum_mm"])
        self.assertEqual(windows["past_24h"]["valid_hours"], 23)
        self.assertEqual(windows["past_24h"]["partial_sum_mm"], 23.0)

    def test_negative_rain_rejected(self):
        r = response()
        r["hourly"]["precipitation"][20] = -1
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_nan_rejected(self):
        r = response()
        r["hourly"]["precipitation"][20] = float("nan")
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_unit_not_mm_rejected(self):
        r = response()
        r["hourly_units"]["precipitation"] = "inch"
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_timezone_not_utc_rejected(self):
        r = response()
        r["utc_offset_seconds"] = -10800
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_gap_in_timestamps_rejected(self):
        r = response()
        r["hourly"]["time"][10] = r["hourly"]["time"][9]
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_array_length_mismatch(self):
        r = response()
        r["hourly"]["precipitation"].pop()
        with self.assertRaises(ValueError):
            collector.validate_hourly(r)

    def test_fetch_hash_and_location_guard(self):
        pts = collector.load_points()["points"]
        raw = json.dumps([response() for _ in pts]).encode("utf-8")
        actual, digest, body, url = collector.fetch_model(pts, "best_match", lambda _: raw)
        self.assertEqual(len(actual), len(pts))
        self.assertEqual(len(digest), 64)
        with self.assertRaises(ValueError):
            collector.fetch_model(pts, "best_match", lambda _: json.dumps(response()).encode())

    def test_missing_group_point_suppresses_mean(self):
        d = collector.load_points()
        pts = [response() for _ in d["points"]]
        index = next(i for i, p in enumerate(d["points"]) if p["id"] == "carmo_mariana")
        pts[index]["hourly"]["precipitation"][169] = None
        report = collector.build_report({"best_match": pts}, d, ANCHOR + timedelta(minutes=35), {"best_match":"abc"})
        summary = report["models"]["best_match"]["groups"]["piranga_carmo"]["windows"]["past_24h"]
        self.assertIsNone(summary["sample_mean_mm"])
        self.assertEqual(summary["valid_points"], 2)
        self.assertFalse(report["hydrological_forecast_ready"])
        self.assertIsNone(report["model_run_utc"])

    def test_model_difference_not_probability(self):
        d = collector.load_points()
        n = len(d["points"])
        payloads = {"gfs_seamless": [response(1.0) for _ in range(n)],
                    "ecmwf_ifs025": [response(2.0) for _ in range(n)]}
        rpt = collector.build_report(payloads, d, ANCHOR, {"gfs_seamless": "a", "ecmwf_ifs025": "b"})
        compare = rpt["model_comparison"]["santo_antonio"]["forecast_24h"]
        self.assertEqual(compare["abs_difference_mm"], 24.0)
        self.assertIn("NOT_probability", compare["meaning"])

    def test_missing_all_hours_null_not_zero(self):
        r = response()
        r["hourly"]["precipitation"] = [None] * len(r["hourly"]["precipitation"])
        w = collector.point_windows(r, ANCHOR)["forecast_72h"]
        self.assertIsNone(w["sum_mm"])
        self.assertIsNone(w["partial_sum_mm"])

    def test_invalid_schema_rejected(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            p = Path(t) / "points.json"
            p.write_text('{"schema":"invalid"}', encoding="utf-8")
            with self.assertRaises(ValueError):
                collector.load_points(p)


if __name__ == "__main__":
    unittest.main()
