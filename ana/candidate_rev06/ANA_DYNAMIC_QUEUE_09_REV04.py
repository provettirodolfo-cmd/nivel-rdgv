"""ANA-09 REV04: catalog-bound request adapter and durable queue primitives.
No network or production activation from this module. Candidate is not coverage.
"""
import datetime as dt, hashlib, json, sqlite3, pathlib, re
DAY=dt.timedelta(days=1)
def canonical(v):
    return json.dumps(v,ensure_ascii=True,sort_keys=True,separators=(',',':'))
def digest(v):
    return hashlib.sha256(canonical(v).encode()).hexdigest()
def windows(a,b,limit):
    a,b=dt.date.fromisoformat(a),dt.date.fromisoformat(b)
    if a>b: raise ValueError('INVERTED_PERIOD')
    while a<=b:
        e=min(b,a+DAY*(limit-1))
        yield str(a),str(e)
        a=e+DAY
def adapter(catalog,ns,station,product,a,b,version=None):
    tele=product.startswith('HidroinfoanaSerieTelemetrica')
    sat=product=='HidrosatSerieDados'
    if ns not in ('HIDRO','HIDROSAT') or (ns=='HIDROSAT')!=sat:
        raise ValueError('NAMESPACE')
    if not station or (ns=='HIDRO' and not re.fullmatch(r'[0-9]+',station)):
        raise ValueError('STATION')
    if not (sat or tele or product.startswith('HidroSerie')):
        raise ValueError('PRODUCT')
    version=version or ('v2' if tele else 'v1')
    if version not in (('v1','v2') if tele else ('v1',)):
        raise ValueError('VERSION')
    routes=[r for r in catalog['operations'] if r['path'].endswith('/'+product+'/'+version) and r['method']=='GET']
    if len(routes)!=1: raise ValueError('ROUTE')
    route=routes[0]
    days=(dt.date.fromisoformat(b)-dt.date.fromisoformat(a)).days+1
    if not 1<=days<=(30 if tele else 366): raise ValueError('WINDOW')
    q={}
    for p in route['parameters']:
        n=p['name']
        if n.startswith('C') and ('Esta' in n or n=='Codigos_Estacoes'): val=station
        elif n=='Tipo Filtro Data': val='DATA_LEITURA'
        elif n.startswith('Data Inicial') or n.startswith('Data de Busca'): val=a
        elif n.startswith('Data Final'): val=b
        elif n.startswith('Hor') and 'Inicial' in n: val='00:00:00'
        elif n.startswith('Hor') and 'Final' in n: val='23:59:59'
        elif n.startswith('Range'): val='HORA_24' if days==1 else 'DIAS_'+str(days)
        else: raise ValueError('UNKNOWN_PARAMETER:'+n)
        if 'enum' in p['schema'] and val not in p['schema']['enum']:
            raise ValueError('ENUM:'+n)
        q[n]=val
    identity={'namespace':ns,'station':station,'product':product,'start':a,'end':b,'filter':q.get('Tipo Filtro Data'),'time_start':q.get(next((n for n in q if n.startswith('Hor') and 'Inicial' in n),'')),'time_end':q.get(next((n for n in q if n.startswith('Hor') and 'Final' in n),''))}
    # Versions remain distinct unless semantic equivalence has been authenticated.
    if tele: identity['version']=version
    return dict(identity,job_id=digest(identity),route=route['path'],parameters=q)
def candidates(station,catalog,today):
    ns,code=station['namespace'],station['station']
    for prod,v in station['products'].items():
        if v['state']=='NAMESPACE_INCOMPATIBLE': continue
        for w in v['observed_windows']:
            if w['verified_useful']: continue
            try: j=adapter(catalog,ns,code,prod,w['start'],w['end'])
            except ValueError: continue
            if j['parameters']!=w['parameters']: continue
            yield dict(j,reason='UNRESOLVED_OBSERVED',release='REVIEW_RETRY',rank=station['rank'])
        for iv in v['cadastral_intervals']:
            if not isinstance(iv['start'],str): continue
            if not any(k.startswith('Tipo_Estacao_') and str(x)=='1' for k,x in iv['fields'].items()): continue
            a=iv['start'][:10]; b=min(iv['end'][:10],today) if isinstance(iv['end'],str) else today
            if a>b: continue
            tele=prod.startswith('HidroinfoanaSerieTelemetrica')
            # Single-day telemetry until real boundary semantics are verified.
            for x,y in windows(a,b,1 if tele else 366):
                overlaps=[w for w in v['observed_windows'] if w['verified_useful'] and w['start']<=y and w['end']>=x]
                if overlaps: continue # never re-fetch a useful interval automatically
                j=adapter(catalog,ns,code,prod,x,y)
                yield dict(j,rank=station['rank'],reason='CADASTRAL_QUERY_CANDIDATE_NOT_COVERAGE',release='REVIEW_DISCOVERY')
class Queue:
    def __init__(self,path):
        self.db=sqlite3.connect(path,timeout=10)
        self.db.execute('PRAGMA synchronous=FULL')
        self.db.execute('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, rank INT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL, attempts INT DEFAULT 0, evidence TEXT)')
        self.db.commit()
    def add(self,jobs):
        with self.db:
            self.db.executemany('INSERT OR IGNORE INTO jobs(id,rank,payload,state) VALUES(?,?,?,?)',((j['job_id'],j['rank'],canonical(j),j['release']) for j in jobs))
    def claim(self,rank,job_id):
        with self.db:
            cur=self.db.execute("UPDATE jobs SET state='IN_FLIGHT',attempts=attempts+1 WHERE id=? AND rank=? AND state='READY' AND NOT EXISTS(SELECT 1 FROM jobs WHERE state='IN_FLIGHT')",(job_id,rank))
            return cur.rowcount==1
    def recover(self):
        with self.db:
            self.db.execute("UPDATE jobs SET state='RECONCILE_REQUIRED' WHERE state='IN_FLIGHT'")
    def close(self): self.db.close()
