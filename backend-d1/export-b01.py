"""Export already parsed B01 staging from a read-only database. Stdout is private."""
import argparse
import json
import sqlite3
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("sha256")
    parser.add_argument("evidence_ref")
    args = parser.parse_args()
    sha = args.sha256.upper()
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        db.row_factory = sqlite3.Row
        with db:
            db.execute("BEGIN")
            record = db.execute(
                """SELECT station_code_ana, raw_http_sha256, raw_http_bytes, manifest_sha256,
                          fetched_at_utc, request_url, method, http_status, content_type,
                          http_date_utc, request_start_utc, request_end_utc, record_count
                   FROM g1_v2_captures WHERE raw_http_sha256 = ?""", (sha,)
            ).fetchone()
            if record is None:
                parser.error("capture missing")
            capture = dict(record, kind="b01-history", evidence_ref=args.evidence_ref)
            rows = [dict(row) for row in db.execute(
                """SELECT source_id, station_code_ana, observed_at_raw, variable, value_raw,
                          value_sha256, raw_http_sha256, observed_timezone, observed_at_utc,
                          level_cm, source_quality_status, stale, publication_allowed
                   FROM g1_v2_observations WHERE raw_http_sha256 = ?
                   ORDER BY observed_at_raw, variable""", (sha,)
            )]
            if len(rows) != capture["record_count"] * 3:
                parser.error("incomplete capture; preserve B01 and investigate")
            for row in rows:
                row["fetched_at_utc"] = capture["fetched_at_utc"]
    print(json.dumps({"capture": capture, "rows": rows}, ensure_ascii=True))


if __name__ == "__main__":
    main()
