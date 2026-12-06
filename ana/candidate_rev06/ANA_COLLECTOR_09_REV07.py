"""REV07: bounded online homologation of the authorized GV day; no production."""
import datetime as dt,json,subprocess,tempfile,msvcrt,pathlib,os,hashlib
from ANA_COLLECTOR_09_REV06 import D,O,STATE,DB,Checkpoint,verified_manifest,reconcile,canonical
from ANA_VALIDATE_JOB_09_REV06 import validate
from ANA_RECONCILE_QUEUE_09_REV06 import reconcile_focal
JOB='8a33e76f92f067d4f7c2e827a04a14211bfac9c13be538084a2c0272e7a2899d'
def now():return dt.datetime.now().astimezone().isoformat()
def record(p,obj):
    b=json.dumps(obj,ensure_ascii=True,indent=2).encode()
    with p.open('xb') as f:f.write(b)
    assert p.read_bytes()==b
    return hashlib.sha256(b).hexdigest()
def main():
    evidence={'at':now(),'job_id':JOB,'production':False,'coverage':'NOT_VERIFIED'}
    log=STATE/('REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S'))
    log.mkdir()
    try:
        with (STATE/'coordinator.lock').open('a+b') as lock:
            lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            try:
                q=Checkpoint(DB)
                try:
                    reconcile(q)
                    row=q.db.execute('SELECT payload,state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()
                    assert row,'MISSING_JOB'
                    job=json.loads(row[0]);evidence['before']=row[1];evidence['previous_attempts']=row[2]
                    m=verified_manifest(JOB)
                    if m:
                        evidence['result']='EXISTING_MANIFEST_NO_REQUEST'
                    else:
                        assert row[1]=='REVIEW_DISCOVERY' and row[2]==0,'UNRESOLVED_PRIOR_ATTEMPT'
                        assert not q.db.execute("SELECT 1 FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED')").fetchone(),'OTHER_UNRESOLVED_JOB'
                        validate(job)
                        assert job['start']==job['end']=='2026-12-04'
                        with tempfile.TemporaryDirectory(prefix='NRDGV_REV07_COORD_') as temp:
                            t=pathlib.Path(temp)
                            f=t/'job.json';f.write_text(canonical(job),encoding='utf-8')
                            worker=t/'ANA_WORKER_09_REV06.ps1';worker.write_bytes((D/worker.name).read_bytes())
                            cmd=['powershell.exe','-NoProfile','-NonInteractive','-File',str(worker),'-JobFile',str(f)]
                            v=subprocess.run(cmd+['-ValidateOnly'],capture_output=True,timeout=45)
                            assert v.returncode==0 and json.loads(v.stdout)['result']=='PASS_VALIDATE_ONLY','WORKER_VALIDATION'
                            assert q.promote(JOB,dict(route_valid=True,period_semantics_verified=True,authorized=True))
                            assert q.claim(1,JOB)
                            evidence['claimed_at']=now()
                            try:
                                with (log/'stdout.json').open('wb') as out,(log/'stderr.log').open('wb') as err:
                                    proc=subprocess.run(cmd,stdout=out,stderr=err,timeout=600)
                                evidence['exit_code']=proc.returncode
                            finally:
                                m=verified_manifest(JOB)
                                if m:
                                    assert q.resolve(JOB,m,True)
                                else:q.recover()
                            evidence['result']='PASS_BOUNDED_ONLINE' if m and m['classification']=='USEFUL' and evidence.get('exit_code')==0 else 'NO_GO_RECONCILE'
                    if m:
                        evidence['manifest']={k:m[k] for k in ('classification','http','native_items','native_dates','raw','partitions','readback','restoration','captured_at')}
                        evidence['retry_after']=m.get('retry_after')
                        if m['classification']=='USEFUL':
                            index_path=sorted(O.glob('INDICE_FILA_ESTACOES_ANA09_REV06_*.json'))[-1]
                            data=json.loads(index_path.read_bytes())
                            p=next((O/'manifests'/JOB).glob('*.json'))
                            reconcile_focal(data,p.relative_to(O).as_posix())
                            target=O/('INDICE_FILA_ESTACOES_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                            evidence['index_sha256']=record(target,data);evidence['index']=str(target)
                    evidence['after']=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()
                    evidence['db_integrity']=q.db.execute('PRAGMA integrity_check').fetchone()[0]
                    evidence['states']=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state'))
                finally:q.close()
            finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
    except Exception as exc:
        evidence['result']='NO_GO';evidence['error_type']=type(exc).__name__;evidence['error']=str(exc)[:200]
    finally:
        evidence['ended_at']=now();evidence['persistent_log']=str(log)
        target=D/('EVIDENCIA_ONLINE_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
        print(json.dumps({'evidence':str(target),'sha256':record(target,evidence),'result':evidence['result'],'after':evidence.get('after'),'manifest':{k:v for k,v in evidence.get('manifest',{}).items() if k!='native_dates'},'error':evidence.get('error')},ensure_ascii=True),flush=True)
if __name__=='__main__':main()
