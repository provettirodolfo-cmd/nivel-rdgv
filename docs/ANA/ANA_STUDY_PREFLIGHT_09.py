"""Read-only checkpoint gate; no acquisition or queue mutation."""
import sqlite3,json
from ANA_COLLECTOR_09_REV06 import DB,verified_manifest
def inspect():
    with sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True) as db:
        integrity=db.execute('PRAGMA integrity_check').fetchone()[0]
        rows=db.execute("SELECT id,state,attempts FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED')").fetchall()
    return dict(integrity=integrity,pending=[dict(job_id=j,state=s,attempts=a,manifest=bool(verified_manifest(j))) for j,s,a in rows],ready=integrity=='ok' and not rows)
if __name__=='__main__':print(json.dumps(inspect()))
