"""P-F01: demonstrative meteorological model collector, NOT a flood forecast.

Model past_hours is a model estimate/reconstruction, not rain gauge observations.
Only pre-approved public Open-Meteo forecast host and models are queried.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
POINTS_PATH = HERE / "points.v1.json"
API = "https://api.open-meteo.com/v1/forecast"
MODELS = ("best_match", "gfs_seamless", "ecmwf_ifs025")
PAST = (24, 72, 168)
FUTURE = (6, 12, 24, 48, 72)
TIMEOUT_SEC = 12
MAX_BODY_BYTES = 5_000_000


def now_utc():
    return datetime.now(timezone.utc)


def utc_hour(dt):
    if dt.tzinfo is None:
        raise ValueError("anchor timezone required")
    return dt.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)


def load_points(path=POINTS_PATH):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if data["schema"] != "rain_points.v1":
        raise ValueError("point schema mismatch")
    ids = [p["id"] for p in data["points"]]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate point ID")
    for p in data["points"]:
        if p["group"] not in data["groups"]:
            raise ValueError("unknown point group")
        if not (-90 <= p["latitude"] <= 90 and -180 <= p["longitude"] <= 180):
            raise ValueError("invalid coordinates")
    return data


def url_for(points, model):
    if model not in MODELS:
        raise ValueError("model not allowed")
    query = urlencode({
        "latitude": ",".join(str(p["latitude"]) for p in points),
        "longitude": ",".join(str(p["longitude"]) for p in points),
        "hourly": "precipitation",
        "timezone": "GMT",
        "precipitation_unit": "mm",
        "past_hours": 169,
        "forecast_hours": 74,
        "models": model,
    })
    return API + "?" + query


def fetch_model(points, model, transport=None):
    """At most two HTTP attempts; transient errors only. No secret headers."""
    url = url_for(points, model)
    if transport is not None:
        body = transport(url)
    else:
        request = Request(url, headers={"User-Agent": "NIVEL-RDGV-P-F01/0.1"})
        for attempt in range(2):
            try:
                with urlopen(request, timeout=TIMEOUT_SEC) as response:
                    body = response.read(MAX_BODY_BYTES + 1)
                break
            except HTTPError as exc:
                retryable = exc.code in (408, 429, 500, 502, 503, 504)
                retry_after = exc.headers.get("Retry-After", "")
                if attempt or not retryable or (retry_after.isdigit() and int(retry_after) > 2):
                    raise
                time.sleep(1)
            except (URLError, TimeoutError):
                if attempt:
                    raise
                time.sleep(1)
    if not isinstance(body, bytes):
        raise ValueError("transport must return bytes")
    if len(body) > MAX_BODY_BYTES:
        raise ValueError("response exceeds body limit")
    raw_hash = hashlib.sha256(body).hexdigest()
    payload = json.loads(body.decode("utf-8"))
    if isinstance(payload, dict) and payload.get("error"):
        raise ValueError("provider returned an error")
    if isinstance(payload, dict):
        payload = [payload]
    if not isinstance(payload, list) or len(payload) != len(points):
        raise ValueError("location count mismatch")
    return payload, raw_hash, body, url


def parse_utc_time(s):
    if not isinstance(s, str) or len(s) != 16:
        raise ValueError("unexpected provider timestamp")
    t = datetime.strptime(s, "%Y-%m-%dT%H:%M")
    return t.replace(tzinfo=timezone.utc)


def safe_mm(x):
    if x is None:
        return None
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        raise ValueError("nonfinite/non-numeric precipitation")
    if x < 0:
        raise ValueError("negative precipitation")
    return float(x)


def validate_hourly(response):
    if response.get("timezone") not in ("GMT", "UTC") or response.get("utc_offset_seconds") != 0:
        raise ValueError("timezone is not UTC")
    if response.get("hourly_units", {}).get("precipitation") != "mm":
        raise ValueError("unit is not mm")
    hourly = response.get("hourly", {})
    times, rain = hourly.get("time", []), hourly.get("precipitation", [])
    if not times or len(times) != len(rain):
        raise ValueError("missing or unequal time/precipitation arrays")
    stamps = [parse_utc_time(t) for t in times]
    if any(b - a != timedelta(hours=1) for a, b in zip(stamps, stamps[1:])):
        raise ValueError("non-hourly or out-of-order timestamps")
    return dict(zip(stamps, [safe_mm(x) for x in rain]))


def window(samples, anchor, n, past):
    if past:
        wanted = [anchor - timedelta(hours=i) for i in range(n - 1, -1, -1)]
    else:
        wanted = [anchor + timedelta(hours=i) for i in range(1, n + 1)]
    vals = [samples.get(t) for t in wanted]
    available = [v for v in vals if v is not None]
    return {
        "sum_mm": round(sum(available), 3) if len(available) == n else None,
        "partial_sum_mm": round(sum(available), 3) if available else None,
        "valid_hours": len(available),
        "expected_hours": n,
        "quality": "MODEL_COMPLETE" if len(available) == n else "MISSING_HOURS",
        "time_end_utc": wanted[-1].isoformat(),
    }


def point_windows(payload, anchor):
    samples = validate_hourly(payload)
    result = {}
    for n in PAST:
        result[f"past_{n}h"] = window(samples, anchor, n, past=True)
    for n in FUTURE:
        result[f"forecast_{n}h"] = window(samples, anchor, n, past=False)
    return result


def grouped_metrics(points_doc, point_results):
    grouped = {}
    for group_id, group_meta in points_doc["groups"].items():
        members = [p for p in points_doc["points"] if p["group"] == group_id]
        row = {"upstream": group_meta["upstream"], "point_ids": [p["id"] for p in members],
               "aggregation": "equal_weight_point_sample_mean_NOT_areal_rainfall",
               "geometry_verified": all(p["geometry_verified"] for p in members),
               "windows": {}}
        for key in [f"past_{n}h" for n in PAST] + [f"forecast_{n}h" for n in FUTURE]:
            values = [point_results[p["id"]]["windows"][key]["sum_mm"] for p in members]
            good = [v for v in values if v is not None]
            row["windows"][key] = {
                "sample_mean_mm": round(sum(good) / len(good), 3) if len(good) == len(members) and good else None,
                "valid_points": len(good), "expected_points": len(members),
                "quality": "SAMPLE_MEAN_NOT_AREAL" if len(good) == len(members) and good else "INCOMPLETE",
            }
        grouped[group_id] = row
    return grouped


def build_report(payloads, points_doc, fetched_at, hashes):
    if fetched_at.tzinfo is None:
        raise ValueError("fetched_at must have timezone")
    anchor = utc_hour(fetched_at)
    model_reports = {}
    for model, responses in payloads.items():
        if model not in MODELS or len(responses) != len(points_doc["points"]):
            raise ValueError("invalid model/response count")
        per_point = {}
        for point, response in zip(points_doc["points"], responses):
            per_point[point["id"]] = {
                "label": point["label"], "group": point["group"],
                "requested_coord": [point["latitude"], point["longitude"]],
                "returned_grid_coord": [response.get("latitude"), response.get("longitude")],
                "windows": point_windows(response, anchor),
            }
        model_reports[model] = {
            "sha256_raw_response": hashes[model],
            "points": per_point,
            "groups": grouped_metrics(points_doc, per_point),
        }
    differences = {}
    if "gfs_seamless" in model_reports and "ecmwf_ifs025" in model_reports:
        for group_id in points_doc["groups"]:
            differences[group_id] = {}
            for window_id in ("forecast_24h", "forecast_72h"):
                g = model_reports["gfs_seamless"]["groups"][group_id]["windows"][window_id]["sample_mean_mm"]
                e = model_reports["ecmwf_ifs025"]["groups"][group_id]["windows"][window_id]["sample_mean_mm"]
                differences[group_id][window_id] = {
                    "abs_difference_mm": round(abs(g-e), 3) if g is not None and e is not None else None,
                    "meaning": "inter_model_disagreement_NOT_probability_or_skill",
                }
    return {
        "schema": "rain_features.v1", "status": "RESEARCH_ONLY_NO_FLOOD_FORECAST",
        "fetched_at_utc": fetched_at.astimezone(timezone.utc).isoformat(),
        "reference_hour_utc": anchor.isoformat(), "model_run_utc": None,
        "historical_semantics": "Open-Meteo forecast endpoint past_hours: MODEL historical estimate, not rain gauge observation",
        "forecast_semantics": "Hourly precipitation is accumulated over preceding hour",
        "coordinate_geometry_verified": False,
        "source": "https://api.open-meteo.com/v1/forecast",
        "attribution": "Weather data by Open-Meteo.com (CC BY 4.0); non-commercial API conditions apply",
        "models": model_reports, "model_comparison": differences,
        "hydrological_forecast_ready": False,
        "prohibited_outputs": ["flood_probability", "river_level_cm", "basin_areal_rainfall_mm", "correlation_as_causation"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default=str(HERE / "evidence" / "rain_features_rev01.json"))
    parser.add_argument("--raw-dir", default=str(HERE / "raw"))
    args = parser.parse_args()
    points_doc = load_points()
    fetched = now_utc()
    payloads, hashes = {}, {}
    raw_dir = Path(args.raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    errors = {}
    for model in MODELS:
        try:
            payload, digest, body, request_url = fetch_model(points_doc["points"], model)
            payloads[model] = payload
            hashes[model] = digest
            # Store audit raw bytes separately from Git in ignored local directory.
            (raw_dir / f"{model}-{fetched.strftime('%Y%m%dT%H%M%SZ')}.json").write_bytes(body)
            print(json.dumps({"model": model, "result": "FETCH_OK", "sha256": digest,
                              "locations": len(payload), "url": request_url}, ensure_ascii=True))
        except Exception as exc:
            errors[model] = type(exc).__name__ + ": " + str(exc)
            print(json.dumps({"model": model, "result": "FETCH_FAILED", "error_type": type(exc).__name__}))
    if not payloads:
        raise SystemExit("No verified response. Existing evidence unchanged.")
    report = build_report(payloads, points_doc, fetched, hashes)
    report["provider_failures"] = errors
    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"evidence_file": str(out), "models": list(payloads), "errors": errors}, ensure_ascii=True))


if __name__ == "__main__":
    main()
