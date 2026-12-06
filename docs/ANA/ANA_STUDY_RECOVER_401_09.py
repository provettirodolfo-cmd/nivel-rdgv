"""One-time migration of the observed pre-rule HTTP401 into bounded recovery."""
import hashlib,datetime as dt,json,msvcrt,time
from ANA_COLLECTOR_09_REV06 import STATE,DB,Checkpoint,verified_manifest
from ANA_ADAPTER_09_REV08 import D
from ANA_RHYTHM_09_CANDIDATE import save
from ANA_STUDY_09_CANDIDATE import load
from ANA_COLLECTOR_09_REV07 import record
JOB='5fcb677462a4b0196242655535cc3214a1c0b778733456bcacabdf0bdb43625e'
def main():
    with (STATE/'study_orchestrator.lock').open('a+b') as outer:
        outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_NBLCK,1)
        try:
            with (STATE/'coordinator.lock').open('a+b') as lock:
                lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
                try:
                    p=STATE/'study_AVAIL01_R01_40.json';raw=p.read_bytes();s=load(p,40)
                    e=s['events'][-1];o=s['outage']
                    assert s['phase']=='REVIEW' and not s['inflight'] and e['job']==JOB and e['status']==401 and e['kind'].startswith('DATA:') and o['status']==401
                    assert not any(x['kind']=='AUTH' and x['start']>=o['first_failure'] for x in s['events'])
                    assert not (STATE/'token_candidate.dpapi').exists(),'REJECTED_TOKEN_NOT_CLEARED'
                    m=verified_manifest(JOB);assert m and m['http']==401 and m['readback'] and m['restoration']
                    q=Checkpoint(DB)
                    try:
                        assert q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()==('REVIEW_REQUIRED',1)
                        assert q.db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
                        assert not q.db.execute("SELECT 1 FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED')").fetchone()
                    finally:q.close()
                    now=time.time()
                    proof=dict(at=dt.datetime.now().astimezone().isoformat(),rule='HTTP401_ONE_REAUTH_TWO_CONTROL_PROBES',job=JOB,prior_state_sha256=hashlib.sha256(raw).hexdigest(),prior_outage=dict(o),prior_event=dict(e),prior_phase=s['phase'],active_seconds=s['active'],committed_rows=sum(s['committed'].values()),manifest=m,local_pause_seconds=now-o['first_failure'],token_cache_absent=True)
                    dest=D/('EVIDENCIA_RECUPERACAO_HTTP401_ANA09_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                    digest=record(dest,proof)
                    e['disposition']='AUTH_RENEWAL_REQUIRED';o['recovery_clock_start']=now;o['local_pause_seconds']=now-o['first_failure'];o['migration_evidence_sha256']=digest
                    s['phase']='RECOVERY';s['segment_start']=None;s['confirmations']=0
                    save(p,s);assert load(p,40)==s
                    print(json.dumps(dict(result='RECOVERY_ENABLED',evidence=str(dest),sha256=digest,rows=sum(s['committed'].values()))))
                finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
        finally:outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
