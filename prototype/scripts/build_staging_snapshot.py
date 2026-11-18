"""Emite snapshot.v1 a partir de DUAS observacoes publicas do evidence log P-A01.
Nao executa HTTP, nao agenda cron, nao publica, nao envia email.
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base))
from src.collector import Staging, parse_ana_xml

raw = (base / "samples" / "ana_legacy_public_two_rows.xml").read_bytes()
# Instante do header E04, usado somente como referencia documental de replay.
at = datetime(2026, 11, 18, 18, 38, 28, tzinfo=timezone.utc)
output = base / "data-staging" / "p-b01.sqlite3"
with_db = Staging(output)
try:
    items = parse_ana_xml(raw, at)
    stats = with_db.ingest(items, raw, at)
    with_db.audit(at, "REPLAY_FIXTURE", digest=stats["sha256"], detail="P-A01-E02-E05, NOT_NEW_HTTP_FETCH")
    snapshot = with_db.snapshot(datetime.now(timezone.utc))
    snapshot["evidence"] = {
        "kind": "RECONSTRUCTED_PUBLIC_FIXTURE",
        "reference": "P-A01 REV01 E02/E03/E04/E05",
        "real_http_performed_by_this_script": False,
        "original_http_response_sha256": None,
        "fixture_sha256": stats["sha256"],
    }
    target = base / "data-staging" / "snapshot.v1.json"
    target.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "STAGING_ONLY",
        "snapshot_path": str(target),
        "db_path": str(output),
        "inserted": stats["inserted"],
        "duplicates": stats["duplicates"],
        "records": len(snapshot["staging_observations"]),
        "current": snapshot["current"],
        "publication_allowed": snapshot["publication_allowed"],
        "fixture_sha256": stats["sha256"],
    }, indent=2))
finally:
    with_db.close()
