"""REV06: reconcile observed query windows without claiming historical coverage.
Offline preparation only. No production activation or automatic retry of empty/error.
"""
import datetime as dt, json, pathlib, hashlib, gzip, collections, sqlite3
from ANA_DYNAMIC_QUEUE_09_REV04 import adapter, windows, canonical, Queue
ROOT=pathlib.Path(__file__).resolve().parents[2]
D=ROOT/'docs/ANA'
O=ROOT/'originais/BANCO_MESTRE_ANA/lotes/ANA-09'
DAY=dt.timedelta(days=1)
def date(x): return dt.date.fromisoformat(x)
def subtract(a,b,intervals):
    remaining=[(date(a),date(b))]
    for x,y in sorted((date(x),date(y)) for x,y in intervals):
        next_=[]
        for l,r in remaining:
            if y<l or x>r: next_.append((l,r)); continue
            if l<x: next_.append((l,x-DAY))
            if y<r: next_.append((y+DAY,r))
        remaining=next_
    return [(str(l),str(r)) for l,r in remaining]
def reconcile_focal(index,manifest_path):
    p=O/manifest_path
    m=json.loads(p.read_bytes())
    assert hashlib.sha256(p.read_bytes()).hexdigest()==p.stem
    assert m['classification']=='USEFUL' and m['readback'] and m['restoration']
    raw=gzip.decompress((O/m['raw']['path']).read_bytes())
    assert hashlib.sha256(raw).hexdigest()==m['raw']['sha256_uncompressed']
    for part in m['partitions']:
        assert hashlib.sha256((O/part['path']).read_bytes()).hexdigest()==part['sha256']
    s=next(s for s in index['stations'] if (s['namespace'],s['station'])==(m['namespace'],m['station']))
    v=s['products'][m['product']]
    key=(m['start'],m['end'],m['parameters'])
    w=next((w for w in v['observed_windows'] if (w['start'],w['end'],w['parameters'])==key),None)
    if w is None:
        w=dict(start=m['start'],end=m['end'],parameters=m['parameters'],evidence=[],verified_useful=False)
        v['observed_windows'].append(w)
    e=dict(manifest=manifest_path,classification=m['classification'],native_items=m['native_items'])
    if e not in w['evidence']: w['evidence'].append(e)
    w['verified_useful']=True
    v['useful_windows']=sum(w['verified_useful'] for w in v['observed_windows'])
    v['unresolved_observed_windows']=sum(not w['verified_useful'] for w in v['observed_windows'])
    v['coverage']='N/D'
    return m
def matching(c,s,p,w):
    try:
        j=adapter(c,s['namespace'],s['station'],p,w['start'],w['end'])
        return j if j['parameters']==w['parameters'] else None
    except (ValueError,KeyError): return None
def prepare(s,c,today):
    jobs={}; discovery=[]
    for p,v in s['products'].items():
        if v['state']=='NAMESPACE_INCOMPATIBLE':continue
        useful=[]; exact=set(); unresolved=[]
        for w in v['observed_windows']:
            j=matching(c,s,p,w)
            if not j:
                discovery.append((p,'PARAMETER_EQUIVALENCE_NOT_VERIFIED',w['start'],w['end']))
                continue
            exact.add(j['job_id'])
            if w['verified_useful']: useful.append((w['start'],w['end']))
            else: unresolved.append((w['start'],w['end']))
        # Observed requests are not proof of complete historical records.
        if useful: discovery.append((p,'OBSERVED_USEFUL_NOT_COMPLETE',None,None))
        for a,b in unresolved: discovery.append((p,'EMPTY_OR_ERROR_REVIEW_NO_AUTORETRY',a,b))
        known=False
        for iv in v['cadastral_intervals']:
            if not isinstance(iv.get('start'),str):
                discovery.append((p,'CADASTRAL_START_UNKNOWN',None,None));continue
            a=iv['start'][:10]; b=min(iv['end'][:10],today) if isinstance(iv.get('end'),str) else today
            if a>b: discovery.append((p,'INVALID_PERIOD',a,b));continue
            known=True
            # Preserve portions outside the queried intervals. Reconcile all remaining
            # completeness uncertainties separately, even for useful responses.
            for l,r in subtract(a,b,useful+unresolved):
                for x,y in windows(l,r,1 if p.startswith('HidroinfoanaSerieTelemetrica') else 366):
                    try: j=adapter(c,s['namespace'],s['station'],p,x,y)
                    except ValueError as exc:
                        discovery.append((p,str(exc),x,y));continue
                    if j['job_id'] not in exact:
                        jobs[j['job_id']]=dict(j,rank=s['rank'],release='REVIEW_DISCOVERY',reason='UNQUERIED_CADASTRAL_SEGMENT')
        if not known:discovery.append((p,'PERIOD_UNKNOWN_DISCOVERY_REQUIRED',None,None))
        if v.get('pending_reasons'):
            discovery.extend((p,'ANA08:'+r,None,None) for r in v['pending_reasons'])
    return list(jobs.values()),list(dict.fromkeys(discovery))
class Checkpoint(Queue):
    def promote(self,job_id,validation):
        if not validation.get('route_valid') or not validation.get('period_semantics_verified') or not validation.get('authorized'):
            return False
        with self.db:
            return self.db.execute("UPDATE jobs SET state='READY' WHERE id=? AND rank=1 AND state='REVIEW_DISCOVERY'",(job_id,)).rowcount==1
    def resolve(self,job_id,manifest,verified):
        if not verified or manifest.get('job_id')!=job_id or not manifest.get('readback') or not manifest.get('restoration'):
            return False
        state='ACQUIRED_UNVERIFIED_COVERAGE' if manifest.get('classification')=='USEFUL' else 'REVIEW_REQUIRED'
        with self.db:
            return self.db.execute("UPDATE jobs SET state=?, evidence=? WHERE id=? AND state IN ('IN_FLIGHT','RECONCILE_REQUIRED')",(state,canonical(manifest),job_id)).rowcount==1
    def release_after_reconciliation(self,job_id,proof_no_commit):
        if not proof_no_commit:return False
        with self.db:
            return self.db.execute("UPDATE jobs SET state='REVIEW_DISCOVERY' WHERE id=? AND state='RECONCILE_REQUIRED'",(job_id,)).rowcount==1
def main():
    idx=O/'INDICE_FILA_ESTACOES_ANA09_REV03_20261206-082945.json'
    c=json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    index=json.loads(idx.read_bytes())
    f='manifests/ee2fd0c58bff557284abea9045c03a0997d014bd9f7729fa69091279886a9af4/e00942ed531daf8d51689b9bb608310051e7b0b34deae0b8f43f5269f135450f.json'
    m=reconcile_focal(index,f); reconcile_focal(index,f)
    jobs,discovery=prepare(index['stations'][0],c,'2026-12-06')
    assert m['job_id'] not in {j['job_id'] for j in jobs}
    assert subtract('2020-01-01','2020-01-10',[('2020-01-04','2020-01-06')])==[('2020-01-01','2020-01-03'),('2020-01-07','2020-01-10')]
    assert any('UNKNOWN' in x[1] for x in discovery)
    q=Checkpoint(':memory:');q.add(jobs);q.add(jobs)
    assert q.db.execute('SELECT count(*) FROM jobs').fetchone()[0]==len(jobs)
    j=jobs[0]['job_id']
    assert not q.promote(j,{})
    assert q.promote(j,dict(route_valid=True,period_semantics_verified=True,authorized=True))
    assert q.claim(1,j) and not q.claim(1,j)
    q.recover()
    assert not q.claim(1,j)
    assert not q.release_after_reconciliation(j,False)
    assert q.release_after_reconciliation(j,True)
    q.close()
    evidence=dict(result='PASS_OFFLINE_RECONCILIATION_AND_STATE_TRANSITIONS',production=False,at=dt.datetime.now().astimezone().isoformat(),focal_manifest=f,focal_records=m['native_items'],focal_excluded=True,gv_candidates=len(jobs),candidate_counts=dict(collections.Counter(j['product'] for j in jobs)),discovery_counts=dict(collections.Counter(x[0] for x in discovery)),discovery=discovery,coverage='NOT_VERIFIED',tests=['interval subtraction','unknown periods','real focal hash and partition readback','idempotent focal merge','no exact repeat','idempotent insert','claim and recovery','no unverified promotion','no blind retry'])
    b=json.dumps(evidence,ensure_ascii=True,indent=2).encode()
    p=D/'EVIDENCIA_RECONCILIACAO_FILA_ANA09_REV06.json'
    with p.open('xb') as f_:f_.write(b)
    assert p.read_bytes()==b
    print(json.dumps({k:v for k,v in evidence.items() if k!='discovery'}))
if __name__=='__main__':main()
