"""Serial, bounded GV homologation. Not the production scheduler."""
import datetime as dt,json,pathlib,subprocess,tempfile,msvcrt,sys,time,hashlib
from ANA_ADAPTER_09_REV08 import D,O,adapter,catalog,validate
from ANA_COLLECTOR_09_REV06 import STATE,DB,Checkpoint,verified_manifest,reconcile,canonical
from ANA_COLLECTOR_09_REV07 import now,record
PRODUCT='HidroinfoanaSerieTelemetricaAdotada'
PLAN=[(PRODUCT,'2026-10-25','2026-10-31',7),(PRODUCT,'2026-09-17','2026-09-30',14),(PRODUCT,'2026-07-21','2026-08-10',21),(PRODUCT,'2026-05-03','2026-06-01',30),('HidroinfoanaSerieTelemetricaDetalhada','2026-12-04','2026-12-04',1),('HidroSerieQA','2023-01-01','2023-12-31',365)]
def latest_index():
    paths=list(O.glob('INDICE_FILA_ESTACOES_ANA09_REV07_*.json'))+list(O.glob('INDICE_FILA_ESTACOES_ANA09_REV08_*.json'))+list(O.glob('INDICE_FILA_ESTACOES_ANA09_REV09_*.json'))
    return max(paths,key=lambda p:p.stem.rsplit('_',1)[-1])
def check_overlap(data,job,probe_days):
    v=data['stations'][0]['products'][job['product']]
    a,b=job['start'],job['end']
    # Guard the hypothetical forward interval too, until the range is observed.
    hi=(dt.date.fromisoformat(b)+dt.timedelta(days=probe_days-1)).isoformat() if job['product'].startswith('Hidroinfoana') and job['product']!=PRODUCT else b
    for w in v['observed_windows']:
        if not (w['end']<a or w['start']>hi):raise ValueError('OBSERVED_OR_ATTEMPTED_WINDOW_OVERLAP')
def reconcile_window(q,data,job,m):
    p=next((O/'manifests'/job['job_id']).glob('*.json'))
    ref=p.relative_to(O).as_posix()
    v=data['stations'][0]['products'][job['product']]
    dates=m.get('observed_calendar_dates',[])
    tele=job['product'].startswith('Hidroinfoana')
    expected=[]
    a=dt.date.fromisoformat(job['start']);b=dt.date.fromisoformat(job['end'])
    while a<=b:expected.append(a.isoformat());a+=dt.timedelta(days=1)
    exact=tele and dates==expected
    useful=m['classification']=='USEFUL'
    if tele and useful:
        if not dates or any(x not in expected for x in dates):
            with q.db:q.db.execute("UPDATE jobs SET state='REVIEW_RANGE_MISMATCH' WHERE id=?",(job['job_id'],))
        with q.db:
            for day in expected:
                ts={t for t in m['native_dates'] if t.startswith(day)}
                want={day+' '+str(dt.timedelta(minutes=i*15)).zfill(8)+'.0' for i in range(96)}
                if job['product']!=PRODUCT:continue # detailed sensors have different native identities
                daily=q.db.execute("SELECT id,state,attempts FROM jobs WHERE rank=1 AND json_extract(payload,'$.product')=? AND json_extract(payload,'$.start')=? AND json_extract(payload,'$.end')=?",(job['product'],day,day)).fetchone()
                if daily and daily[0]!=job['job_id'] and daily[1:]==('REVIEW_DISCOVERY',0):
                    state='ACQUIRED_VIA_RANGE_UNVERIFIED_COVERAGE' if ts==want else 'REVIEW_PARTIAL_RANGE'
                    q.db.execute('UPDATE jobs SET state=?,evidence=? WHERE id=?',(state,canonical(dict(range_job=job['job_id'],observed_timestamps=len(ts),missing_expected=sorted(want-ts),coverage='NOT_VERIFIED')),daily[0]))
                if ts!=want:q.db.execute('INSERT OR IGNORE INTO discovery VALUES(?,?,?,?)',(job['product'],'PARTIAL_EXPECTED_15MIN_RANGE',day,day))
    observed_start=min(dates) if tele and dates else job['start']
    observed_end=max(dates) if tele and dates else job['end']
    w=dict(start=observed_start,end=observed_end,parameters=job['parameters'],verified_useful=useful,evidence=[dict(manifest=ref,classification=m['classification'],native_items=m['native_items'],job_id=job['job_id'],requested_start=job['start'],requested_end=job['end'],observed_dates=dates,coverage='NOT_VERIFIED')])
    if not any(any(x.get('manifest')==ref for x in y['evidence']) for y in v['observed_windows']):v['observed_windows'].append(w)
    v['useful_windows']=sum(x['verified_useful'] for x in v['observed_windows']);v['unresolved_observed_windows']=sum(not x['verified_useful'] for x in v['observed_windows']);v['coverage']='N/D'
    data.setdefault('rev08_manifests',[])
    if ref not in data['rev08_manifests']:data['rev08_manifests'].append(ref)
    v.setdefault('range_discovery',[]).append(dict(job_id=job['job_id'],observed_dates=dates,requested_start=job['start'],requested_end=job['end'],calendar_matches=exact,timezone='NOT_VERIFIED'))
    out=O/('INDICE_FILA_ESTACOES_ANA09_REV09_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
    return dict(index=str(out),index_sha256=record(out,data),calendar_matches=exact,observed_dates=dates,manifest=ref,native_items=m['native_items'],native_unique_dates=len(m['native_dates']),classification=m['classification'],http=m['http'],raw_bytes=m['raw']['bytes_uncompressed'],readback=m['readback'],restoration=m['restoration'],captured_at=m['captured_at'],retry_after=m.get('retry_after'))
def run(job,n,q,data,validate_only):
    jid=job['job_id'];ev=dict(at=now(),job_id=jid,product=job['product'],start=job['start'],end=job['end'],range_days=n,production=False)
    m=verified_manifest(jid)
    if m:
        ev['result']='EXISTING_MANIFEST_NO_REQUEST'
        if not validate_only and not any(x.endswith('/'+jid+'/'+pathlib.Path(x).name) for x in data.get('rev08_manifests',[])):ev.update(reconcile_window(q,data,job,m))
        return ev
    check_overlap(data,job,n)
    validate(job)
    with tempfile.TemporaryDirectory(prefix='NRDGV_REV09_WORKER_') as temp:
        t=pathlib.Path(temp);f=t/'job.json';f.write_text(canonical(job),encoding='utf-8')
        worker=t/'ANA_WORKER_09_REV08.ps1';worker.write_bytes((D/worker.name).read_bytes())
        cmd=['powershell.exe','-NoProfile','-NonInteractive','-File',str(worker),'-JobFile',str(f)]
        v=subprocess.run(cmd+['-ValidateOnly'],capture_output=True,timeout=45)
        assert v.returncode==0 and json.loads(v.stdout)['result']=='PASS_VALIDATE_ONLY','WORKER_VALIDATION_FAILED'
        if validate_only:return ev|{'result':'PASS_VALIDATE_ONLY','parameters':job['parameters']}
        q.add([job])
        row=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(jid,)).fetchone()
        assert row[0]=='REVIEW_DISCOVERY' and row[1] in (0,1),'PRIOR_ATTEMPT'
        if row[1]:
            prior=D/('EVIDENCIA_AUTH_RECONCILE_ANA09_REV09_'+jid+'.json')
            if not prior.exists():prior=D/'EVIDENCIA_AUTH_RECONCILE_ANA09_REV08.json'
            proof=json.loads(prior.read_bytes())
            assert proof['job_id']==jid and proof['no_data_request'] and proof['no_manifest'] and proof['released_attempt']==1
        ev['attempt']=row[1]+1
        f.write_text(canonical(job|{'attempt':ev['attempt']}),encoding='utf-8')
        # One-shot bounded probe, not a release of unverified range semantics.
        with q.db:
            assert q.db.execute("UPDATE jobs SET state='READY' WHERE id=? AND rank=1 AND state='REVIEW_DISCOVERY' AND attempts=?",(jid,row[1])).rowcount==1
        assert q.claim(1,jid)
        log=STATE/('REV09_'+jid[:12]+'_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S'));log.mkdir()
        ev['persistent_log']=str(log)
        try:
            with (log/'stdout.json').open('wb') as out,(log/'stderr.log').open('wb') as err:
                proc=subprocess.run(cmd,stdout=out,stderr=err,timeout=600)
            ev['exit_code']=proc.returncode
        finally:
            m=verified_manifest(jid)
            if m:assert q.resolve(jid,m,True)
            else:q.recover()
        if not m:return ev|{'result':'NO_GO_NO_MANIFEST'}
        ev.update(reconcile_window(q,data,job,m))
        ev['result']='PASS_MATERIAL_PROBE' if m['classification']=='USEFUL' and ev['exit_code']==0 else 'REVIEW_RESPONSE'
    return ev

def retry_auth(ev,j,n,q,data):
    # Retry only an authenticated pre-data failure, with verified absence of any commit.
    import email.utils
    jid=j['job_id']
    if ev.get('result')!='NO_GO_NO_MANIFEST' or ev.get('attempt')!=1:return ev
    log=pathlib.Path(ev['persistent_log'])
    try: a=json.loads((log/'stdout.json').read_bytes())
    except (OSError,ValueError):return ev
    status=a.get('auth_status')
    if status not in (401,429,503,504) or a.get('stage') not in ('AUTHENTICATION','RATE_LIMIT','UNAVAILABLE'):return ev
    if verified_manifest(jid) or (O/'manifests'/jid).exists():return ev
    row=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(jid,)).fetchone()
    if row!=('RECONCILE_REQUIRED',1):return ev
    delay=65 if status in (429,503,504) else 2
    header=a.get('auth_retry_after')
    if header:
        try:
            delay=max(delay,int(header)) if str(header).isdigit() else max(delay,(email.utils.parsedate_to_datetime(header)-dt.datetime.now(dt.timezone.utc)).total_seconds())
        except (ValueError,TypeError,OverflowError):return ev
    # Do not blindly release a deferred retry when the delay exceeds this bounded homologation.
    elapsed=(dt.datetime.now().astimezone()-dt.datetime.fromisoformat(a['at'])).total_seconds()
    wait=max(0,delay-elapsed)
    if wait>180:return ev|{'retry_deferred':True,'retry_after_seconds':wait}
    time.sleep(wait)
    if verified_manifest(jid) or (O/'manifests'/jid).exists():return ev
    proof=dict(at=now(),job_id=jid,auth_status=status,stage=a['stage'],no_data_request=True,no_manifest=True,released_attempt=1,backoff_seconds=delay,source_log=str(log/'stdout.json'),original=ev)
    record(D/('EVIDENCIA_AUTH_RECONCILE_ANA09_REV09_'+jid+'.json'),proof)
    assert q.release_after_reconciliation(jid,True)
    result=run(j,n,q,data,False)
    result['recovery']=dict(auth_status=status,backoff_seconds=delay,previous_attempt=1,proof='EVIDENCIA_AUTH_RECONCILE_ANA09_REV09_'+jid+'.json')
    return result
def run_recoverable(j,n,q,data,validate_only):
    ev=run(j,n,q,data,validate_only)
    return ev if validate_only else retry_auth(ev,j,n,q,data)

def main():
    validate_only='--validate-only' in sys.argv
    all_results=[]
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            q=Checkpoint(DB)
            try:
                reconcile(q)
                assert not q.db.execute("SELECT 1 FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED')").fetchone(),'UNRESOLVED_JOB'
                data=json.loads(latest_index().read_bytes())
                for p,a,b,n in PLAN:
                    j=dict(adapter(catalog(),'HIDRO','56850000',p,a,b),rank=1,release='REVIEW_DISCOVERY',reason='BOUNDED_REV08_HOMOLOGATION')
                    try:ev=run(j,n,q,data,validate_only)
                    except Exception as exc:ev=dict(result='NO_GO',job_id=j['job_id'],product=p,start=a,end=b,error_type=type(exc).__name__,error=str(exc)[:150])
                    ev['ended_at']=now();ev['db_integrity']=q.db.execute('PRAGMA integrity_check').fetchone()[0];ev['states']=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state'))
                    name='EVIDENCIA_REV08_'+('VALIDATE_' if validate_only else 'ONLINE_')+j['job_id'][:12]+'_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json'
                    ev['evidence_sha256']=record(D/name,ev);ev['evidence']=name
                    print(json.dumps(ev,ensure_ascii=True),flush=True);all_results.append(ev)
                    if ev['result'].startswith('NO_GO') or ev.get('http') in (401,403,429,503):break
                    if not validate_only:time.sleep(2)
            finally:q.close()
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
