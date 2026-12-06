"""Specific REV10 pre-data reconciliation after confirmed recovery. Preserve attempts."""
import datetime as dt,json,hashlib,msvcrt,sys,time
from ANA_COLLECTOR_09_REV06 import STATE,DB,Checkpoint,verified_manifest
from ANA_ADAPTER_09_REV08 import D,O
from ANA_STUDY_09_CANDIDATE import load
from ANA_COLLECTOR_09_REV07 import record
from ANA_STUDY_PRECHECK_09 import JOB,CONTROL,SID
PROOF=D/('EVIDENCIA_AUTH_RECONCILE_STUDY_'+JOB+'.json')
def main():
    with (STATE/'study_orchestrator.lock').open('a+b') as outer:
        outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_NBLCK,1)
        try:
            with (STATE/'coordinator.lock').open('a+b') as lock:
                lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
                try:
                    sp=STATE/f'study_{SID}_40.json';s=load(sp,40)
                    assert s['phase']=='COLLECT' and not s['inflight'] and not s['outage']
                    probes=[e for e in s['events'] if e['kind'].startswith('PROBE:')]
                    assert len(probes)>=2 and all(e['status']==200 and e['valid'] and e['job']==CONTROL for e in probes[-2:])
                    assert probes[-1]['start']-probes[-2]['start']>=60
                    assert time.time()-probes[-1]['end']<600,'RECOVERY_PROOF_STALE'
                    assert verified_manifest(CONTROL)['classification']=='USEFUL'
                    assert not verified_manifest(JOB) and not (O/'manifests'/JOB).exists()
                    logs=[STATE/'REV09_2cc43b554cb1_20261206-121829'/'stdout.json',STATE/'REV09_2cc43b554cb1_20261206-121940'/'stdout.json']
                    evidence=[]
                    for f,status in zip(logs,(503,504)):
                        b=f.read_bytes();e=json.loads(b)
                        assert e['stage']=='UNAVAILABLE' and e['auth_status']==status and e['line']==77 and e['result']=='NO_GO'
                        evidence.append(dict(path=str(f),sha256=hashlib.sha256(b).hexdigest(),status=status,at=e['at']))
                    q=Checkpoint(DB)
                    try:
                        row=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()
                        assert row==('RECONCILE_REQUIRED',2)
                        proof=dict(at=dt.datetime.now().astimezone().isoformat(),job_id=JOB,no_data_request=True,no_manifest=True,released_attempt=2,control_job=CONTROL,probes=probes[-2:],source_logs=evidence,precheck_sha256=hashlib.sha256(sp.read_bytes()).hexdigest(),historical_gap_unobserved=True)
                        if PROOF.exists():raise RuntimeError('PROOF_ALREADY_EXISTS_REVIEW')
                        record(PROOF,proof)
                        with q.db:
                            assert q.db.execute("UPDATE jobs SET state='REVIEW_DISCOVERY',evidence=? WHERE id=? AND state='RECONCILE_REQUIRED' AND attempts=2",(json.dumps(proof,sort_keys=True),JOB)).rowcount==1
                        assert q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()==('REVIEW_DISCOVERY',2)
                        print(json.dumps(dict(result='RECONCILED_PREDATA',job_id=JOB,attempts_preserved=2,proof=str(PROOF))),flush=True)
                    finally:q.close()
                finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
        finally:outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
