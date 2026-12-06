"""Candidate only: serial ANA pacing, persistent across worker invocations.
No network, credentials, or production activation. Call under existing exclusive lock.
"""
import argparse, datetime as dt, email.utils, json, os, pathlib, statistics, tempfile, time
STAGES=(60,50,40,30,20)
POLICY='NORMAL_20_60_20261206'
MIN_BACKOFF=65
def initial():
    return dict(policy=POLICY, stage=0, ceiling=len(STAGES)-1, streak=0, failures=0, last_end=0, not_before=0,
                inflight=None, samples={}, calls=0, auth_calls=0, setbacks=[])
def wait_seconds(s, now):
    if s['inflight'] is not None:
        raise RuntimeError('INFLIGHT_REQUIRES_RECONCILIATION')
    return max(0,s['not_before']-now,s['last_end']+STAGES[s['stage']]-now)
def begin(s,kind,now):
    if wait_seconds(s,now)>0: raise RuntimeError('PACE_NOT_READY')
    s['inflight']={'kind':kind,'start':now}
    s['calls']+=1
    if kind=='AUTH':s['auth_calls']+=1
def retry_after_seconds(value,now):
    if not value:return 0
    try:
        v=float(value)
        if v>=0:return v
    except ValueError:pass
    parsed=email.utils.parsedate_to_datetime(value)
    if parsed is None or parsed.tzinfo is None:raise ValueError('INVALID_RETRY_AFTER')
    return max(0,parsed.timestamp()-now)
def finish(s,kind,status,latency,now,retry_after=''):
    if not s['inflight'] or s['inflight']['kind']!=kind:
        raise RuntimeError('MISSING_REQUEST_PROVENANCE')
    if latency<0:raise ValueError('INVALID_LATENCY')
    s['last_end']=now
    s['inflight']=None
    samples=s['samples'].get(kind,[])
    baseline=statistics.median(samples) if len(samples)>=3 else None
    recent=samples[-2:]+[latency]
    earlier=samples[:-2]
    trend_base=statistics.median(earlier) if len(earlier)>=5 else None
    rising=trend_base is not None and statistics.median(recent)>max(trend_base*1.25,trend_base+1)
    slow=(baseline is not None and latency>max(baseline*1.5,baseline+2)) or rising
    if status!=200 or slow:
        previous=s['stage']
        s['stage']=max(0,previous-1);s['streak']=0
        s['ceiling']=min(s['ceiling'],s['stage'])
        s['setbacks'].append(dict(at=now,kind=kind,status=status,latency=latency,interval=STAGES[previous],reason='LATENCY' if slow and status==200 else 'HTTP'))
        s['setbacks']=s['setbacks'][-200:]
        if status!=200:
            s['failures']+=1
            delay=min(3600,MIN_BACKOFF*2**min(s['failures']-1,6))
            s['not_before']=max(s['not_before'],now+delay,now+retry_after_seconds(retry_after,now))
        return
    s['failures']=0
    s['samples'][kind]=(samples+[latency])[-20:]
    if kind!='AUTH':
        s['streak']+=1
        if s['streak']>=20:
            s['stage']=min(s['ceiling'],s['stage']+1)
            s['streak']=0
def load(p):
    if not p.exists():return initial()
    s=json.loads(p.read_text(encoding='utf-8'))
    if set(s)!=set(initial()) or s['policy']!=POLICY or not 0<=s['stage']<=s['ceiling']<len(STAGES):raise ValueError('INVALID_OR_LEGACY_PACE_STATE_REQUIRES_RECONCILIATION')
    return s
def save(p,s):
    p.parent.mkdir(parents=True,exist_ok=True)
    fd,name=tempfile.mkstemp(prefix='.ana-pace-',dir=p.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f:
            json.dump(s,f,sort_keys=True);f.flush();os.fsync(f.fileno())
        os.replace(name,p)
    finally:
        if os.path.exists(name):os.unlink(name)
def selftest():
    s=initial();t=1000
    for i in range(20):
        t+=wait_seconds(s,t);begin(s,'DATA:TEST',t);t+=3;finish(s,'DATA:TEST',200,3,t)
    assert STAGES[s['stage']]==50 and wait_seconds(s,t)==50
    t+=50;begin(s,'DATA:TEST',t);t+=12;finish(s,'DATA:TEST',200,12,t)
    assert STAGES[s['stage']]==60 and s['ceiling']==s['stage'] and s['streak']==0
    for i in range(20):
        t+=wait_seconds(s,t);begin(s,'DATA:TEST',t);t+=3;finish(s,'DATA:TEST',200,3,t)
    assert STAGES[s['stage']]==60 and len(s['setbacks'])==1
    t+=60;begin(s,'AUTH',t);t+=2;finish(s,'AUTH',429,2,t,'180')
    assert STAGES[s['stage']]==60 and wait_seconds(s,t)==180
    t+=180;begin(s,'AUTH',t);t+=2;finish(s,'AUTH',503,2,t)
    assert STAGES[s['stage']]==60 and wait_seconds(s,t)==130
    t+=130;begin(s,'DATA:TEST',t)
    try:wait_seconds(s,t+1000)
    except RuntimeError:pass
    else:raise AssertionError('interrupted request not guarded')
    assert s['calls']==44 and s['auth_calls']==2
    assert min(STAGES)==20 and max(STAGES)==60 and len(s['setbacks'])==3
    # Stable simulation reaches but never crosses the permitted floor.
    stable=initial();u=1000
    for i in range(120):
        u+=wait_seconds(stable,u);begin(stable,'DATA:TEST',u);u+=3;finish(stable,'DATA:TEST',200,3,u)
    assert STAGES[stable['stage']]==20 and wait_seconds(stable,u)==20
    # Gradual slowdown is detected before an HTTP failure.
    for latency in (4.1,4.2,4.3):
        u+=wait_seconds(stable,u);begin(stable,'DATA:TEST',u);u+=latency;finish(stable,'DATA:TEST',200,latency,u)
    assert STAGES[stable['stage']]>20 and stable['ceiling']<len(STAGES)-1
    with tempfile.TemporaryDirectory(prefix='NRDGV_PACE_TEST_') as tmp:
        p=pathlib.Path(tmp)/'state.json';save(p,s);assert load(p)==s
    print(json.dumps({'result':'PASS_OFFLINE','tests':['20_successes','latency_recession','persistent_ceiling','20s_floor_60s_normal_ceiling','stable_floor','early_latency_trend','retry_after','progressive_backoff','inflight_gate','atomic_state'],'network_requests':0}))
def main():
    ap=argparse.ArgumentParser();ap.add_argument('action',choices=['before','after','selftest'])
    ap.add_argument('--state',type=pathlib.Path);ap.add_argument('--kind')
    ap.add_argument('--status',type=int);ap.add_argument('--latency',type=float);ap.add_argument('--retry-after',default='')
    a=ap.parse_args()
    if a.action=='selftest':selftest();return
    if not a.state or not a.kind:ap.error('state and kind required')
    s=load(a.state)
    if a.action=='before':
        time.sleep(wait_seconds(s,time.time()))
        begin(s,a.kind,time.time())
    else:
        finish(s,a.kind,a.status,a.latency,time.time(),a.retry_after)
    save(a.state,s)
if __name__=='__main__':main()
