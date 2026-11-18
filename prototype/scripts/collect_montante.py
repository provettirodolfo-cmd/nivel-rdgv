"""P-E01: uma varredura ANA no dispositivo autorizado, staging privado apenas.
--live executa GET real (1 por estacao), sem cron, sem alterar snapshot.v1 publico.
Sem --live: somente le readback SQLite local.
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

BASE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE))
from src.montante import MultiStaging,STATIONS,fetch_station,SourceUnavailable,AuthorizationRequired,BadPayload

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--live",action="store_true",help="explicitamente habilita consulta publica de leitura ANA")
    parser.add_argument("--start",default="2026-11-17")
    parser.add_argument("--end",default="2026-11-18")
    parser.add_argument("--stations",nargs="+",default=["56719998","56825000","56539000","56696000","56661000","56110005"])
    options=parser.parse_args()
    dest=BASE/"data-staging"
    db=MultiStaging(dest/"p-e01-montante.sqlite3")
    results=[]
    try:
        if options.live:
            for code in options.stations:
                if code not in STATIONS:
                    results.append({"station":code,"status":"INVALID_CODE"})
                    continue
                at=datetime.now(timezone.utc)
                if not db.reserve_poll(code,at):
                    results.append({"station":code,"status":"CACHED_THROTTLE"})
                    continue
                try:
                    body,http_date=fetch_station(code,options.start,options.end)
                    stat=db.ingest(code,body,datetime.now(timezone.utc),event="FETCH_OK")
                    # Arquivo bruto somente em area ignorada pelo Git; um por codigo para auditoria.
                    (dest/("ana_"+code+"_private.xml")).write_bytes(body)
                    results.append({"station":code,"status":"STAGED","http_date":http_date,**stat})
                except (SourceUnavailable,AuthorizationRequired,BadPayload,ValueError) as exc:
                    db.audit(at,code,"FETCH_ERROR",detail=type(exc).__name__)
                    results.append({"station":code,"status":type(exc).__name__})
        summary=db.summary()
        summary["fetch_audit"]=[{"station":r["station"],"fetched_at_utc":r["at_utc"],"payload_sha256":r["sha256"]}
            for r in db.db.execute("SELECT station,at_utc,sha256 FROM audit WHERE event='FETCH_OK' ORDER BY id")]
        summary["run_report"]={"performed_live_fetch":options.live,"start":options.start,"end":options.end,"results":results,
            "generated_at_utc":datetime.now(timezone.utc).isoformat()}
        outfile=dest/"p-e01-summary.json"
        outfile.write_text(json.dumps(summary,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
        print(json.dumps({"output":str(outfile),"status":"STAGING_ONLY","results":results,
            "records":{k:v["n_observations"] for k,v in summary["stations"].items()},
            "publication_allowed":summary["publication_allowed"]},indent=2,ensure_ascii=False))
    finally:
        db.close()
if __name__=="__main__":main()
