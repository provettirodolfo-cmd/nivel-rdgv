"""Recoverable GV homologation, terminating on material gates. No production scheduler."""
import argparse,datetime as dt,json,msvcrt,time,subprocess,sys
from ANA_COLLECTOR_09_REV06 import D,O,STATE,DB,Checkpoint,verified_manifest,reconcile
from ANA_COLLECTOR_09_REV07 import now,record
from ANA_COLLECTOR_GV_STUDY_09_CANDIDATE import latest_index,check_overlap,run,PRODUCT
from ANA_STUDY_09_CANDIDATE import load,report
import pathlib,re
from ANA_ADAPTER_09_REV08 import adapter,catalog
DAY=dt.timedelta(days=1)
DETAIL='HidroinfoanaSerieTelemetricaDetalhada'
def other(q,data,cat,p):
    rows=q.db.execute("SELECT payload FROM jobs WHERE rank=1 AND state='REVIEW_DISCOVERY' AND attempts=0 AND json_extract(payload,'$.product')=? ORDER BY json_extract(payload,'$.end') DESC",(p,)).fetchall()
    jobs=[json.loads(x[0]) for x in rows]
    jobs=[j for j in jobs if j['namespace']=='HIDRO' and j['station']=='56850000']
    closed=(dt.date.today()-DAY).isoformat()
    if p!=DETAIL:
        jobs=[dict(adapter(cat,'HIDRO','56850000',p,j['start'],closed),rank=1,release='REVIEW_DISCOVERY',reason='CLOSED_SEGMENT_OF_OPEN_CANDIDATE') if j['end']>closed else j for j in jobs if j['start']<=closed]
    else:
        jobs=[j for j in jobs if j['end']<=closed]
    if p==DETAIL:
        eligible={dt.date.fromisoformat(j['start']) for j in jobs if j['start']==j['end']}
        jobs=[dict(adapter(cat,'HIDRO','56850000',p,(end-(n-1)*DAY).isoformat(),end.isoformat()),rank=1,release='REVIEW_DISCOVERY',reason='DYNAMIC_DETAIL_PROBE') for n in (30,21,14,7,2) for end in sorted(eligible,reverse=True) if all(end-i*DAY in eligible for i in range(n))]+jobs
    for j in jobs:
        n=(dt.date.fromisoformat(j['end'])-dt.date.fromisoformat(j['start'])).days+1
        if verified_manifest(j['job_id']):continue
        try:check_overlap(data,j,n)
        except ValueError:continue
        return j,n,len(jobs)
    return None,None,len(jobs)

def verified_sizes():
    sizes={1,2} # DIAS_2: REV07 actual retrospective range
    for p in sorted(D.glob('EVIDENCIA_REV08_ONLINE_*.json')):
        e=json.loads(p.read_bytes())
        if e.get('product')==PRODUCT and e.get('calendar_matches') is True and e.get('result')=='PASS_MATERIAL_PROBE':
            m=verified_manifest(e['job_id'])
            assert m and m['classification']=='USEFUL' and m['readback'] and m['restoration']
            sizes.add(e['range_days'])
    return sorted(sizes,reverse=True)
def choose(q,data,sizes,cat):
    rows=q.db.execute("SELECT id,payload FROM jobs WHERE rank=1 AND state='REVIEW_DISCOVERY' AND attempts=0 AND json_extract(payload,'$.product')=? AND json_extract(payload,'$.start')=json_extract(payload,'$.end')",(PRODUCT,)).fetchall()
    eligible={}
    for jid,payload in rows:
        j=json.loads(payload);a=dt.date.fromisoformat(j['start'])
        if a<dt.date.today() and j['namespace']=='HIDRO' and j['station']=='56850000':eligible[a]=jid
    # Prefer the longest materially verified request; among equal lengths prefer latest days.
    for n in sizes:
        for end in sorted(eligible,reverse=True):
            start=end-DAY*(n-1)
            if not all(start+DAY*i in eligible for i in range(n)):continue
            j=dict(adapter(cat,'HIDRO','56850000',PRODUCT,start.isoformat(),end.isoformat()),rank=1,release='REVIEW_DISCOVERY',reason='DYNAMIC_GV_ADOPTED_VERIFIED_RANGE')
            if verified_manifest(j['job_id']):continue
            try:check_overlap(data,j,n)
            except ValueError:continue
            return j,n,len(eligible)
    return None,None,len(eligible)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--validate-only',action='store_true')
    ap.add_argument('--arm',type=int,choices=(20,30,40,60),default=40)
    ap.add_argument('--study-id',default='ROUND01')
    args=ap.parse_args()
    assert re.fullmatch(r'[A-Za-z0-9_-]{1,40}',args.study_id)
    sp=STATE/('study_'+args.study_id+'_'+str(args.arm)+'.json')
    sizes=verified_sizes();assert 30 in sizes
    cat=catalog()
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            q=Checkpoint(DB)
            try:
                reconcile(q)
                assert not q.db.execute("SELECT 1 FROM jobs WHERE state IN ('READY','IN_FLIGHT','RECONCILE_REQUIRED')").fetchone(),'UNRESOLVED_JOB'
                data=json.loads(latest_index().read_bytes())
                products=[PRODUCT,DETAIL]+[p for p in data['stations'][0]['products'] if p.startswith('HidroSerie')]
                i=0; exhausted=set()
                if not args.validate_only:
                    for e in load(sp,args.arm)['events']:
                        if e.get('disposition')=='DEFER_QUERY_CONTINUE' and e.get('status')==417:
                            m=verified_manifest(e['job'])
                            if not m or m.get('http')!=417 or not m.get('readback') or not m.get('restoration'):raise RuntimeError('HTTP417_MANIFEST_NOT_VERIFIED')
                            exhausted.add(m['product'])
                            print(json.dumps({'event':'HTTP417_PRODUCT_DEFERRED_FOR_ARM','product':m['product'],'job':e['job']}),flush=True)
                while len(exhausted)<len(products):
                    p=products[i%len(products)]; i+=1
                    if p in exhausted:continue
                    j,n,eligible=choose(q,data,sizes,cat) if p==PRODUCT else other(q,data,cat,p)
                    if j is None:
                        print(json.dumps({'result':'NO_ELIGIBLE_PRODUCT_WINDOW','product':p,'candidate_windows':eligible,'coverage':'NOT_VERIFIED'}),flush=True);exhausted.add(p);continue
                    if not args.validate_only:
                        st=load(sp,args.arm)
                        if st['phase']!='COLLECT':
                            print(json.dumps(report(st,time.time())),flush=True);break
                    ev=run(j,n,q,data,args.validate_only,args.arm,args.study_id)
                    ev.update(dynamic_selection=True,verified_sizes=sizes,eligible_daily_before=eligible,ended_at=now(),db_integrity=q.db.execute('PRAGMA integrity_check').fetchone()[0],states=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state')))
                    name='EVIDENCIA_STUDY_MULTI_'+('DYNAMIC_VALIDATE_' if args.validate_only else 'ONLINE_DYNAMIC_')+j['job_id'][:12]+'_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json'
                    ev['evidence_sha256']=record(D/name,ev)
                    print(json.dumps(ev,ensure_ascii=True),flush=True)
                    if not args.validate_only and ev.get('manifest'):
                        try:
                            monitor=subprocess.run([sys.executable,str(D/'ANA_MONITOR_09_REV09.py')],check=False,timeout=90)
                            if monitor.returncode:print(json.dumps({'event':'MONITOR_REFRESH_DEFERRED','exit_code':monitor.returncode}),flush=True)
                        except (OSError,subprocess.TimeoutExpired) as exc:
                            print(json.dumps({'event':'MONITOR_REFRESH_DEFERRED','error_type':type(exc).__name__}),flush=True)
                    if args.validate_only:
                        exhausted.add(p);continue
                    if ev.get('http')==417:
                        if not ev.get('manifest') or not ev.get('readback') or not ev.get('restoration') or ev.get('db_integrity')!='ok':raise RuntimeError('HTTP417_PERSISTENCE_GATE')
                        exhausted.add(p)
                        print(json.dumps({'event':'HTTP417_DEFER_QUERY_CONTINUE','product':p,'job':ev['job_id'],'manifest':ev['manifest']}),flush=True)
                        continue
                    if ev['result'].startswith('NO_GO') or ev.get('http') in (401,403,429,503,504):
                        print(json.dumps({'stop':'RECOVERY_OR_HTTP_GATE','product':p}),flush=True);return 2
                    if p==DETAIL and n>7:
                        print(json.dumps({'event':'DETAIL_RANGE_REVIEW_DEFERRED','product':p,'days':n,'calendar_matches':ev.get('calendar_matches'),'classification':ev.get('classification'),'manifest':ev.get('manifest'),'coverage':'NOT_VERIFIED'}),flush=True)
                        if ev.get('classification')=='USEFUL' and ev.get('readback') and ev.get('restoration') and ev.get('calendar_matches') is not True:
                            exhausted.add(p)  # defer affected product only; continue independent eligible work
                    if ev.get('classification')!='USEFUL':
                        exhausted.add(p)
                    if not args.validate_only:
                        st=load(sp,args.arm)
                        print(json.dumps(report(st,time.time())),flush=True)
                        if st['phase']!='COLLECT':break
            finally:q.close()
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':raise SystemExit(main())
