"""Reconcile observed detail days without asserting daily completeness."""
import json,datetime as dt,msvcrt
from ANA_COLLECTOR_09_REV06 import D,O,STATE,DB,Checkpoint,verified_manifest,canonical
from ANA_COLLECTOR_09_REV07 import record
def apply(q):
    changes=[]
    with q.db:
        for p in sorted((O/'manifests').rglob('*.json')):
            m=json.loads(p.read_bytes())
            if m.get('product')!='HidroinfoanaSerieTelemetricaDetalhada' or m.get('classification')!='USEFUL' or m.get('station')!='56850000' or not m.get('route','').endswith('/v2'):continue
            assert verified_manifest(m['job_id'])==m
            for day in m.get('observed_calendar_dates',[]):
                if not m['start']<=day<=m['end']:continue
                row=q.db.execute("SELECT id,state,attempts FROM jobs WHERE rank=1 AND json_extract(payload,'$.product')=? AND json_extract(payload,'$.start')=? AND json_extract(payload,'$.end')=?",(m['product'],day,day)).fetchone()
                if not row or row[1:]!=('REVIEW_DISCOVERY',0):continue
                ev=dict(range_job=m['job_id'],manifest=p.relative_to(O).as_posix(),observed_native_times=sum(t.startswith(day) for t in m['native_dates']),coverage='NOT_VERIFIED',route=m['route'],reason='OBSERVED_DETAIL_DAY_NO_COMPLETENESS_ASSERTION')
                assert q.db.execute("UPDATE jobs SET state='ACQUIRED_VIA_RANGE_UNVERIFIED_COVERAGE', evidence=? WHERE id=? AND state='REVIEW_DISCOVERY' AND attempts=0",(canonical(ev),row[0])).rowcount==1
                changes.append(dict(day=day,job_id=row[0],**ev))
    return changes
def main():
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            q=Checkpoint(DB)
            try:
                changes=apply(q);assert not apply(q)
                ev=dict(at=dt.datetime.now().astimezone().isoformat(),result='PASS_OBSERVED_DETAIL_DAYS_IDEMPOTENT',changes=changes,coverage='NOT_VERIFIED',states=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state')),integrity=q.db.execute('PRAGMA integrity_check').fetchone()[0])
                p=D/('EVIDENCIA_RECONCILIACAO_DETALHADA_ANA09_REV10_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                print(json.dumps(dict(evidence=str(p),sha256=record(p,ev),changes=len(changes),states=ev['states'],integrity=ev['integrity']),ensure_ascii=True),flush=True)
            finally:q.close()
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
