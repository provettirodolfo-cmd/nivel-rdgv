"""Reclassify the recorded data HTTP 417; retain original response and checkpoint."""
import json,hashlib,datetime as dt,msvcrt
from ANA_COLLECTOR_09_REV06 import STATE,DB,Checkpoint,verified_manifest
from ANA_ADAPTER_09_REV08 import D
from ANA_RHYTHM_09_CANDIDATE import save
from ANA_STUDY_09_CANDIDATE import load
from ANA_COLLECTOR_09_REV07 import record
JOB='99af49c87af1e8c93ebc5bc222bd2e04e9bf5892b4165f0ddf5ee0bc8cf92e77'
def main():
    with (STATE/'study_orchestrator.lock').open('a+b') as outer:
        outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_NBLCK,1)
        try:
            with (STATE/'coordinator.lock').open('a+b') as lock:
                lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
                try:
                    p=STATE/'study_AVAIL01_R01_40.json';raw=p.read_bytes();s=load(p,40)
                    if s['phase']=='COLLECT' and any(e.get('job')==JOB and e.get('disposition')=='DEFER_QUERY_CONTINUE' for e in s['events']):
                        print('ALREADY_RECLASSIFIED');return
                    e=s['events'][-1];o=s['outage']
                    assert s['phase']=='REVIEW' and not s['inflight'] and e['job']==JOB and e['status']==417 and e['kind'].startswith('DATA:') and o['status']==417
                    m=verified_manifest(JOB)
                    assert m and m['http']==417 and m['classification']=='HTTP_417' and m['readback'] and m['restoration']
                    q=Checkpoint(DB)
                    try:
                        assert q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()==('REVIEW_REQUIRED',1)
                        assert q.db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
                    finally:q.close()
                    proof=dict(at=dt.datetime.now().astimezone().isoformat(),rule='HTTP417_DATA_DEFER_QUERY_CONTINUE',job=JOB,prior_state_sha256=hashlib.sha256(raw).hexdigest(),prior_outage=o,prior_event=dict(e),prior_phase=s['phase'],active_seconds=s['active'],committed_rows=sum(s['committed'].values()),manifest=m,local_idle_not_server_outage=True)
                    dest=D/('EVIDENCIA_RECLASSIFICACAO_HTTP417_ANA09_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                    digest=record(dest,proof)
                    e['disposition']='DEFER_QUERY_CONTINUE';s.setdefault('reclassified_query_errors',[]).append(dict(evidence=str(dest),sha256=digest,prior_outage=o))
                    s['phase']='COLLECT';s['outage']=None;s['confirmations']=0;s['consecutive_failures']=0;s['segment_start']=None
                    save(p,s);assert load(p,40)==s
                    print(json.dumps(dict(result='RECLASSIFIED',phase=s['phase'],active_seconds=s['active'],committed_rows=sum(s['committed'].values()),evidence=str(dest),sha256=digest)))
                finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
        finally:outer.seek(0);msvcrt.locking(outer.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
