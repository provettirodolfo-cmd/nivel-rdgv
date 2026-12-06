"""Controlled two-day V2 probe; preserve native timestamps and never infer coverage."""
import datetime as dt,json,subprocess,tempfile,msvcrt,pathlib,sys,hashlib,os
from ANA_COLLECTOR_09_REV06 import D,O,STATE,DB,Checkpoint,verified_manifest,reconcile,canonical
from ANA_DYNAMIC_QUEUE_09_REV04 import adapter
from ANA_PERSIST_09_REV04 import commit
from ANA_RECONCILE_QUEUE_09_REV06 import reconcile_focal
from ANA_COLLECTOR_09_REV07 import now,record
START='2026-11-17'
END='2026-11-18'
PRODUCT='HidroinfoanaSerieTelemetricaAdotada'
def expected():
    c=json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    return adapter(c,'HIDRO','56850000',PRODUCT,START,END,'v2')
def validate(job):
    e=expected()
    assert all(job.get(k)==v for k,v in e.items()),'PROBE_CONTRACT'
    assert not (O/'manifests'/e['job_id']).exists(),'EXISTING_MANIFEST'
    return e
def persist(meta,raw):
    # Distinguish API input dates from observed dates; do not claim coverage.
    try:
        body=json.loads(raw) if meta['http']==200 else {}
        items=body.get('items',[]) if isinstance(body,dict) else []
    except (ValueError,UnicodeError):items=[]
    times=sorted(str(x.get('Data_Hora_Medicao')) for x in items if isinstance(x,dict)) if isinstance(items,list) else []
    meta['probe_range_semantics']='UNVERIFIED'
    meta['observed_first']=times[0] if times else None
    meta['observed_last']=times[-1] if times else None
    meta['observed_dates']=sorted(set(x[:10] for x in times))
    return commit(meta,raw)
def main():
    e=expected();jid=e['job_id'];job=dict(e,rank=1,release='REVIEW_DISCOVERY',reason='BOUNDED_RANGE_SEMANTICS_PROBE')
    ev=dict(at=now(),job_id=jid,production=False,coverage='NOT_VERIFIED',requested_start=START,requested_end=END,parameters=e['parameters'])
    log=STATE/('RANGE_RETRY_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S'));log.mkdir()
    try:
        with (STATE/'coordinator.lock').open('a+b') as lock:
            lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            try:
                q=Checkpoint(DB)
                try:
                    reconcile(q)
                    assert not q.db.execute("SELECT 1 FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED') AND id<>?",(jid,)).fetchone(),'OTHER_UNRESOLVED_JOB'
                    previous=STATE/'RANGE_REV07_20261206-102103'/'stdout.json'
                    prior=json.loads(previous.read_bytes())
                    assert prior['line']==93 and prior['auth_status']==200 and prior['result']=='NO_GO'
                    assert verified_manifest(jid) is None and not (O/'manifests'/jid).exists()
                    assert not list(pathlib.Path(os.environ['LOCALAPPDATA']).glob('NRDGV_ANA09_FOCAL_*'))
                    row=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(jid,)).fetchone()
                    assert row==('RECONCILE_REQUIRED',1),'NOT_EXPECTED_RECONCILIATION_STATE'
                    ev['reconciliation']={'prior_log_sha256':hashlib.sha256(previous.read_bytes()).hexdigest(),'prior_failure_line':93,'no_manifest':True,'no_focal_temp':True,'prior_line_before_raw_persist':True,'read_only_GET':True,'changed_timeout_seconds':60,'prior_timeout_seconds':30,'cause':'LATENCY_TIMEOUT_HYPOTHESIS_NOT_VERIFIED'}
                    assert q.release_after_reconciliation(jid,True)
                    idx=sorted(O.glob('INDICE_FILA_ESTACOES_ANA09_REV07_*.json'))[-1]
                    data=json.loads(idx.read_bytes())
                    v=data['stations'][0]['products'][PRODUCT]
                    for w in v['observed_windows']:
                        assert w['end']<'2026-11-15' or w['start']>'2026-11-19','OBSERVED_WINDOW_OVERLAP'
                    q.add([job]);validate(job)
                    row=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(jid,)).fetchone()
                    assert row==('REVIEW_DISCOVERY',1),'PRIOR_ATTEMPT'
                    with tempfile.TemporaryDirectory(prefix='NRDGV_REV07_RANGE_') as t:
                        t=pathlib.Path(t);f=t/'job.json';f.write_text(canonical(job),encoding='utf-8')
                        worker=t/'worker.ps1'
                        source=(D/'ANA_WORKER_09_REV06.ps1').read_text(encoding='utf-8-sig')
                        source=source.replace("'ANA_VALIDATE_JOB_09_REV06.py') $JobFile","'ANA_RANGE_PROBE_09_REV07_RETRY.py') --validate $JobFile")
                        source=source.replace("'ANA_PERSIST_09_REV04.py') $metafile $rawfile","'ANA_RANGE_PROBE_09_REV07_RETRY.py') --persist $metafile $rawfile")
                        assert '--validate $JobFile' in source and '--persist $metafile' in source
                        source=source.replace("FromSeconds(30)","FromSeconds(60)")
                        source=source.replace("$res=$http.SendAsync($req).GetAwaiter().GetResult()\n $code=", "$ev.classification='DATA_REQUEST'; $res=$http.SendAsync($req).GetAwaiter().GetResult()\n $code=")
                        source=source.replace("exception_type=$_.Exception.GetType().FullName;", "exception_type=$_.Exception.GetType().FullName;inner_type=if($_.Exception.InnerException){$_.Exception.InnerException.GetType().FullName}else{$null};")
                        worker.write_text(source,encoding='utf-8')
                        cmd=['powershell.exe','-NoProfile','-NonInteractive','-File',str(worker),'-JobFile',str(f)]
                        a=subprocess.run(cmd+['-ValidateOnly'],capture_output=True,timeout=45)
                        assert a.returncode==0 and json.loads(a.stdout)['result']=='PASS_VALIDATE_ONLY'
                        # Dedicated one-shot probe promotion; no assertion of verified range semantics.
                        with q.db:
                            assert q.db.execute("UPDATE jobs SET state='READY' WHERE id=? AND rank=1 AND state='REVIEW_DISCOVERY' AND attempts=1",(jid,)).rowcount==1
                        assert q.claim(1,jid)
                        try:
                            with (log/'stdout.json').open('wb') as out,(log/'stderr.log').open('wb') as err:
                                p=subprocess.run(cmd,stdout=out,stderr=err,timeout=600)
                            ev['exit_code']=p.returncode
                        finally:
                            m=verified_manifest(jid)
                            if m:assert q.resolve(jid,m,True)
                            else:q.recover()
                    if m:
                        ev['manifest']=m
                        times=m['native_dates']
                        requested=[START,END]
                        dates=sorted(set(x[:10] for x in times))
                        ev['observed_dates']=dates
                        ev['first']=times[0] if times else None;ev['last']=times[-1] if times else None
                        ev['matches_nominal_range']=dates==requested
                        ev['unique_timestamps']=len(times)
                        ev['counts_by_date']={a:sum(x.startswith(a) for x in times) for a in dates}
                        ev['result']='PASS_RANGE_OBSERVED' if m['classification']=='USEFUL' and ev['exit_code']==0 else 'NO_GO_RANGE'
                        if m['classification']=='USEFUL':
                            # Supersede daily candidates only for full observed 96-point days.
                            with q.db:
                                for a,n in ev['counts_by_date'].items():
                                    if n==96:
                                        expected_times=[a+' '+str(dt.timedelta(minutes=i*15)).zfill(8)+'.0' for i in range(96)]
                                        if sorted(x for x in times if x.startswith(a))!=expected_times:continue
                                        row=q.db.execute("SELECT id,state,attempts FROM jobs WHERE json_extract(payload,'$.product')=? AND json_extract(payload,'$.start')=? AND json_extract(payload,'$.end')=? AND rank=1",(PRODUCT,a,a)).fetchone()
                                        if row and row[1:] == ('REVIEW_DISCOVERY',0):
                                            q.db.execute("UPDATE jobs SET state='ACQUIRED_VIA_RANGE_UNVERIFIED_COVERAGE',evidence=? WHERE id=?",(canonical({'range_job':jid,'native_dates':96,'observed_date':a}),row[0]))
                            if dates==requested:
                                path=next((O/'manifests'/jid).glob('*.json'))
                                reconcile_focal(data,path.relative_to(O).as_posix())
                                target=O/('INDICE_FILA_ESTACOES_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                                ev['index_sha256']=record(target,data);ev['index']=str(target)
                            else:
                                ev['index_update']='NOT_APPLIED_NOMINAL_RANGE_MISMATCH'
                    else:ev['result']='NO_GO_NO_MANIFEST'
                    ev['states']=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state'));ev['db_integrity']=q.db.execute('PRAGMA integrity_check').fetchone()[0]
                finally:q.close()
            finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
    except Exception as x:
        ev['result']='NO_GO';ev['error_type']=type(x).__name__;ev['error']=str(x)[:200]
    finally:
        ev['ended_at']=now();ev['persistent_log']=str(log)
        target=D/('EVIDENCIA_RANGE_RETRY_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
        h=record(target,ev)
        print(json.dumps({k:v for k,v in ev.items() if k!='manifest'}|{'evidence':str(target),'sha256':h,'native_items':ev.get('manifest',{}).get('native_items'),'http':ev.get('manifest',{}).get('http')},ensure_ascii=True),flush=True)
if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='--validate':
        print(json.dumps(validate(json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8-sig'))),ensure_ascii=True))
    elif len(sys.argv)>1 and sys.argv[1]=='--persist':
        print(json.dumps(persist(json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8-sig')),pathlib.Path(sys.argv[3]).read_bytes()),ensure_ascii=True))
    else:main()
