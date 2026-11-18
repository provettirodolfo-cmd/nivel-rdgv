"""Replay integral da captura ANA, SEM network. Usa caminhos ja persistidos no Drive."""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from src.replay_g1_v2 import G1V2Staging

parser = argparse.ArgumentParser()
parser.add_argument("--xml", type=Path, required=True)
parser.add_argument("--manifest", type=Path, required=True)
parser.add_argument("--db", type=Path, default=root / "data-staging" / "g1_v2.sqlite3")
parser.add_argument("--raw-dir", type=Path, default=root / "data-staging" / "raw")
parser.add_argument("--evidence", type=Path, default=root / "data-staging" / "g1_v2_replay_evidence.json")
parser.add_argument("--snapshot", type=Path, default=root / "samples" / "snapshot.v1.g1v2.json")
args = parser.parse_args()
now = datetime.now(timezone.utc)
s = G1V2Staging(args.db, args.raw_dir)
try:
    run = s.ingest_integral(args.xml, args.manifest, now)
    snapshot = s.snapshot_v1(now)
    # Prova integral existe apenas no storage privado; JSON de evidencia e publico-safe.
    evidence = {
        "kind": "REAL_INTEGRAL_XML_OFFLINE_REPLAY",
        "contract": "P-A01.G1.v2",
        "real_http_performed_by_this_script": False,
        "records": run["records"],
        "variable_rows": run["variable_rows"],
        "inserted": run["inserted"],
        "duplicates": run["duplicates"],
        "conflicts": run["conflicts"],
        "null_values": run["null_values"],
        "raw_http_sha256": run["raw_http_sha256"],
        "raw_http_bytes": run["readback"]["capture_bytes"],
        "manifest_sha256": run["readback"]["manifest_sha256"],
        "readback": run["readback"],
        "provenance": {k: v for k, v in run["provenance"].items()
                       if k not in ("request_url",)},
        "snapshot": {"current": snapshot["current"],
                     "history_count": len(snapshot["history"]),
                     "publication_allowed": snapshot["publication_allowed"],
                     "stale": snapshot["health"]["stale"],
                     "source_qc": snapshot["staging"]["source_qc"]},
    }
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text(json.dumps(evidence, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    args.snapshot.parent.mkdir(parents=True, exist_ok=True)
    args.snapshot.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    if run["records"] != 166 or run["readback"]["gate_violations"] or snapshot["publication_allowed"]:
        raise RuntimeError("aceite P-A01.G1.v2 violado")
    print(json.dumps(evidence, ensure_ascii=False, indent=2))
finally:
    s.close()
