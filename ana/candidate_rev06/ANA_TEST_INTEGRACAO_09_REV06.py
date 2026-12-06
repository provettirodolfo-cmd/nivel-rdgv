"""Bounded offline integration test; no ANA requests, no production scheduling."""
import datetime as dt, json, hashlib, subprocess, tempfile, pathlib, collections
from ANA_RECONCILE_QUEUE_09_REV06 import D,O,adapter,reconcile_focal,prepare,Checkpoint
from ANA_VALIDATE_JOB_09_REV06 import validate
def write_new(p,data):
    b=json.dumps(data,ensure_ascii=True,separators=(',',':')).encode()
    with p.open('xb') as f:f.write(b)
    assert p.read_bytes()==b
    return hashlib.sha256(b).hexdigest()
def main():
    src=O/'INDICE_FILA_ESTACOES_ANA09_REV03_20261206-082945.json'
    c=json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    index=json.loads(src.read_bytes())
    focal='manifests/ee2fd0c58bff557284abea9045c03a0997d014bd9f7729fa69091279886a9af4/e00942ed531daf8d51689b9bb608310051e7b0b34deae0b8f43f5269f135450f.json'
    m=reconcile_focal(index,focal)
    jobs,discovery=prepare(index['stations'][0],c,dt.date.today().isoformat())
    job=next(j for j in jobs if j['product']=='HidroinfoanaSerieTelemetricaAdotada' and j['start']=='2026-12-04')
    validate(job)
    try:validate(m)
    except ValueError:pass
    else:raise AssertionError('DUPLICATE_NOT_BLOCKED')
    with tempfile.TemporaryDirectory(prefix='NRDGV_REV06_TEST_') as t:
        tmp=pathlib.Path(t); db=tmp/'checkpoint.sqlite'; jf=tmp/'job.json'
        jf.write_text(json.dumps(job),encoding='utf-8')
        q=Checkpoint(db);q.add(jobs)
        assert q.promote(job['job_id'],dict(route_valid=True,period_semantics_verified=True,authorized=True))
        assert q.claim(1,job['job_id']);q.close()
        q=Checkpoint(db);q.recover()
        assert q.db.execute('SELECT state FROM jobs WHERE id=?',(job['job_id'],)).fetchone()[0]=='RECONCILE_REQUIRED'
        assert not q.claim(1,job['job_id'])
        assert not q.release_after_reconciliation(job['job_id'],False)
        q.close()
        local_worker=tmp/'ANA_WORKER_09_REV06.ps1'; local_worker.write_bytes((D/'ANA_WORKER_09_REV06.ps1').read_bytes())
        proc=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-File',str(local_worker),'-JobFile',str(jf),'-ValidateOnly'],capture_output=True,encoding='utf-8',errors='replace',timeout=30)
        if proc.returncode!=0:raise RuntimeError('WORKER_VALIDATE_FAILED:'+proc.stdout[-1000:]+proc.stderr[-1000:])
        result=json.loads(proc.stdout.strip().splitlines()[-1])
        assert result['result']=='PASS_VALIDATE_ONLY' and result['job_id']==job['job_id']
    assert not tmp.exists()
    stamp=dt.datetime.now().strftime('%Y%m%d-%H%M%S')
    index.update(stage='E03_RECONCILED_REV06',generated_at=dt.datetime.now().astimezone().isoformat(),source_index=src.name,source_focal=focal,runtime_release=False)
    index['stations'][0]['candidate_counts_rev06']=dict(collections.Counter(j['product'] for j in jobs))
    index['stations'][0]['discovery_pending_rev06']=discovery
    p=O/('INDICE_FILA_ESTACOES_ANA09_REV06_'+stamp+'.json')
    h=write_new(p,index)
    ev=dict(result='PASS_BOUNDED_OFFLINE_INTEGRATION',production=False,at=dt.datetime.now().astimezone().isoformat(),worker_validation=result,worker_exit_code=proc.returncode,checkpoint_reopened=True,recovery_requires_reconciliation=True,duplicate_focal_rejected=True,fixture_removed=not tmp.exists(),reconciled_index=p.name,index_sha256=h,station_count=len(index['stations']),gv_candidates=len(jobs),coverage='NOT_VERIFIED')
    out=D/'EVIDENCIA_INTEGRACAO_ANA09_REV06.json'
    evhash=write_new(out,ev)
    print(json.dumps(dict(ev,evidence_sha256=evhash)))
if __name__=='__main__':main()
