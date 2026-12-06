"""ANA-09 controlled availability study. Offline testable; no HTTP in this module.
Single writer under worker lock. State and request journal atomically saved together.
"""
import argparse,json,pathlib,time,statistics,math,tempfile
from ANA_RHYTHM_09_CANDIDATE import save,retry_after_seconds
ARMS=(40,60,30,20)
ACTIVE_TARGET=5400
PROBE_GAP=60
def initial(arm=40):
    if arm not in ARMS:raise ValueError('ARM')
    return dict(schema=1,arm=arm,phase='COLLECT',active=0.0,waiting=0.0,
                last_start=None,last_end=None,last_good=None,segment_start=None,
                outage=None,episodes=[],events=[],inflight=None,not_before=0,
                committed={},consecutive_failures=0,confirmations=0)
def wait(s,t,kind):
    if s['inflight']:raise RuntimeError('INFLIGHT_RECONCILE')
    if s['phase'] in ('REVIEW','COMPLETE'):raise RuntimeError(s['phase'])
    if kind.startswith('DATA:') and s['phase']=='RECOVERY':raise RuntimeError('CONTROL_PROBE_REQUIRED')
    if kind.startswith('PROBE:') and s['phase']!='RECOVERY':raise RuntimeError('NO_OPEN_OUTAGE')
    if s['phase']=='RECOVERY' and s.get('outage',{}).get('status')==401:
        attempts=[e for e in s['events'] if e['kind']=='AUTH' and e['start']>=s['outage']['first_failure']]
        if kind=='AUTH' and attempts:raise RuntimeError('AUTH_RENEWAL_ALREADY_ATTEMPTED')
        if kind.startswith('PROBE:') and not any(e['status']==200 and e['valid'] for e in attempts):raise RuntimeError('FRESH_AUTH_REQUIRED')
    gap=PROBE_GAP if s['phase']=='RECOVERY' else s['arm']
    return max(0,s['not_before']-t,(s['last_start']+gap-t) if s['last_start'] is not None else 0)
def begin(s,kind,t,job='',token_age=None):
    if wait(s,t,kind)>0:raise RuntimeError('NOT_DUE')
    # Exclude prolonged local inactivity from the active collection clock.
    if s['phase']=='COLLECT' and s['segment_start'] is not None and s['last_end'] is not None and t-s['last_end']>max(120,2*s['arm']):
        s['active']+=max(0,s['last_end']-s['segment_start']);s['segment_start']=None
    if s['segment_start'] is None and s['phase']=='COLLECT':s['segment_start']=t
    recent={str(w):sum(1 for e in s['events'] if t-w<=e['start']<=t) for w in (300,900,1800,3600)}
    s['inflight']=dict(kind=kind,start=t,job=job,token_age=token_age,
                       interval=None if s['last_start'] is None else t-s['last_start'],
                       arm=s['arm'],prior_calls=recent)
    s['last_start']=t
def finish(s,kind,status,latency,t,retry='',valid=False,received=0):
    e=s['inflight']
    if not e or e['kind']!=kind:raise RuntimeError('PROVENANCE')
    if t<e['start'] or latency<0:raise ValueError('CLOCK')
    e.update(end=t,status=status,latency=latency,valid=bool(valid),bytes=received,retry_after=retry)
    s['events'].append(e);s['inflight']=None;s['last_end']=t
    is_auth=kind=='AUTH'; is_probe=kind.startswith('PROBE:')
    success=status==200 and valid
    if success:
        if is_auth and s['phase']=='RECOVERY' and s.get('outage',{}).get('status')==401:
            s['not_before']=max(s['not_before'],t+PROBE_GAP)
        if not is_auth:s['last_good']=t
        if is_probe:
            o=s['outage']
            if o['first_valid'] is None:o['first_valid']=t
            if s['confirmations']==0:o['stable_return']=t
            s['confirmations']+=1
            if s['confirmations']>=2:
                clock=o.get('recovery_clock_start',o['first_failure'])
                o['confirmed']=t;o['observed_wait']=t-clock;o['first_return_wait']=o['first_valid']-clock
                o['last_failed_observation']=o['attempts'][-1]['end'];o['recovery_window_seconds']=o['stable_return']-o['last_failed_observation']
                s['waiting']+=o['observed_wait'];s['episodes'].append(o);s['outage']=None
                s['phase']='COMPLETE' if s['active']>=ACTIVE_TARGET else 'COLLECT'
                s['segment_start']=None;s['consecutive_failures']=0;s['confirmations']=0
        elif not is_auth and s['segment_start'] is not None:
            if s['active']+t-s['segment_start']>=ACTIVE_TARGET:
                s['active']+=t-s['segment_start'];s['segment_start']=None;s['phase']='COMPLETE'
        return
    if status==417 and kind.startswith('DATA:') and s['phase']=='COLLECT':
        e['disposition']='DEFER_QUERY_CONTINUE'
        s['not_before']=max(s['not_before'],t+retry_after_seconds(retry,t))
        return
    original_phase=s['phase']
    original_outage=s['outage']
    if s['outage'] is None:
        if s['segment_start'] is not None:s['active']+=max(0,e['start']-s['segment_start'])
        s['segment_start']=None
        s['outage']=dict(first_failure=t,failed_start=e['start'],last_good=s['last_good'],
                         arm=s['arm'],first_valid=None,confirmed=None,status=status,attempts=[])
    s['outage']['attempts'].append(dict(start=e['start'],end=t,status=status,kind=kind))
    s['confirmations']=0;s['consecutive_failures']+=1
    s['phase']='RECOVERY'
    delay=max(PROBE_GAP,retry_after_seconds(retry,t))
    if status==200 or status in (401,403,429) or (400<=status<500 and status!=408):
        s['phase']='REVIEW'
    if status==401 and kind.startswith('DATA:') and original_phase=='COLLECT' and original_outage is None:
        # At most one re-authentication per incident; repeated rejection in 15 min requires review.
        recent_401=[x for x in s['events'][:-1] if x['status']==401 and t-x['end']<900]
        if not recent_401:
            s['phase']='RECOVERY';e['disposition']='AUTH_RENEWAL_REQUIRED'
    elif original_outage and original_outage['status']==401 and is_auth:
        s['phase']='REVIEW'  # No repeated authentication after any failed renewal.
    s['not_before']=max(s['not_before'],t+delay)
def commit(s,job,rows):
    if rows<0:raise ValueError('ROWS')
    if job in s['committed'] and s['committed'][job]!=rows:raise ValueError('COMMIT_CONFLICT')
    s['committed'][job]=rows
def report(s,t):
    active=s['active']+(max(0,(s['last_end'] or s['segment_start'])-s['segment_start']) if s['segment_start'] is not None else 0)
    waiting=s['waiting']+(max(0,t-s['outage'].get('recovery_clock_start',s['outage']['first_failure'])) if s['outage'] and s['phase']=='RECOVERY' else 0)
    rows=sum(s['committed'].values())
    wall=max(0,t-s['events'][0]['start']) if s['events'] else 0
    return dict(arm=s['arm'],phase=s['phase'],active_seconds=active,waiting_seconds=waiting,
                elapsed_seconds=wall,unclassified_seconds=max(0,wall-active-waiting),
                episodes=s['episodes'],open_outage=s['outage'],requests=len(s['events']),
                useful_rows=rows,rows_per_wall_hour=3600*rows/wall if wall else None,
                availability=active/(active+waiting) if active+waiting else None)
def load(p,arm=40):
    if not p.exists():return initial(arm)
    s=json.loads(p.read_text(encoding='utf-8'))
    if s['schema']!=1 or s['arm']!=arm:raise RuntimeError('STATE_OR_ARM_MISMATCH')
    return s
def selftest():
    s=initial();begin(s,'DATA:x',1000,'a',5);finish(s,'DATA:x',200,10,1010,valid=True);commit(s,'a',12)
    assert wait(s,1010,'DATA:x')==30
    begin(s,'DATA:x',1040,'b');finish(s,'DATA:x',503,5,1045)
    assert s['active']==40 and s['arm']==40 and s['phase']=='RECOVERY'
    assert wait(s,1045,'PROBE:x')==60
    begin(s,'PROBE:x',1105);finish(s,'PROBE:x',200,2,1107,valid=True)
    assert s['phase']=='RECOVERY'
    begin(s,'PROBE:x',1165);finish(s,'PROBE:x',200,2,1167,valid=True)
    assert s['phase']=='COLLECT' and s['waiting']==122 and s['arm']==40
    assert s['episodes'][0]['first_return_wait']==62
    assert report(s,1167)['useful_rows']==12
    begin(s,'DATA:x',1205);finish(s,'DATA:x',429,2,1207,'180')
    assert s['phase']=='REVIEW' and s['not_before']==1387
    with tempfile.TemporaryDirectory(prefix='NRDGV_STUDY_TEST_') as d:
        p=pathlib.Path(d)/'s.json';save(p,s);assert load(p)==s
    a=initial(20);begin(a,'DATA:x',1000);finish(a,'DATA:x',200,5401,6401,valid=True)
    assert a['phase']=='COMPLETE'
    b=initial();begin(b,'DATA:x',1000);finish(b,'DATA:x',200,1,1001,valid=True)
    begin(b,'DATA:x',2000);finish(b,'DATA:x',200,1,2001,valid=True)
    assert report(b,2001)['active_seconds']==2 and report(b,2001)['unclassified_seconds']==999
    c=initial();begin(c,'DATA:x',1000);finish(c,'DATA:x',200,1,1001,valid=False);assert c['phase']=='REVIEW'
    d=initial();begin(d,'DATA:gran',1000,'g');finish(d,'DATA:gran',417,.3,1001)
    assert d['phase']=='COLLECT' and d['outage'] is None and d['events'][-1]['disposition']=='DEFER_QUERY_CONTINUE'
    assert wait(d,1001,'DATA:other')==39
    begin(d,'DATA:other',1040,'other');finish(d,'DATA:other',200,1,1041,valid=True);assert d['phase']=='COLLECT'
    e=initial();begin(e,'AUTH',1000);finish(e,'AUTH',417,1,1001);assert e['phase']=='REVIEW'
    print('PASS_HTTP417_DATA_CONTINUATION_AND_AUTH_GATE')
    f=initial();begin(f,'DATA:x',1000);finish(f,'DATA:x',401,1,1001)
    assert f['phase']=='RECOVERY' and wait(f,1001,'AUTH')==60
    begin(f,'AUTH',1061);finish(f,'AUTH',200,1,1062,valid=True)
    assert wait(f,1062,'PROBE:x')==60
    try:wait(f,1062,'AUTH');raise AssertionError('duplicate auth allowed')
    except RuntimeError as exc:assert str(exc)=='AUTH_RENEWAL_ALREADY_ATTEMPTED'
    begin(f,'PROBE:x',1122);finish(f,'PROBE:x',200,1,1123,valid=True)
    begin(f,'PROBE:x',1182);finish(f,'PROBE:x',200,1,1183,valid=True)
    assert f['phase']=='COLLECT' and f['episodes'][-1]['status']==401
    begin(f,'DATA:x',1222);finish(f,'DATA:x',401,1,1223);assert f['phase']=='REVIEW'
    g=initial();begin(g,'DATA:x',1000);finish(g,'DATA:x',401,1,1001,'120');assert wait(g,1001,'AUTH')==120
    begin(g,'AUTH',1121);finish(g,'AUTH',503,1,1122);assert g['phase']=='REVIEW'
    h=initial();begin(h,'DATA:x',1000);finish(h,'DATA:x',401,1,1001);begin(h,'AUTH',1061);finish(h,'AUTH',200,1,1062,valid=True);begin(h,'PROBE:x',1122);finish(h,'PROBE:x',401,1,1123);assert h['phase']=='REVIEW'
    print('PASS_HTTP401_BOUNDED_REAUTH_TWO_PROBES_RETRY_AFTER_REPEATED_REJECTION')
    print(json.dumps({'result':'PASS_OFFLINE','tests':['start_to_start','fixed_arm','active_clock','failure_clock','two_probes','first_return','committed_rows','rate_limit_gate','atomic_restart','90min_gate','local_idle_excluded','invalid_envelope_review'],'network_requests':0}))
def main():
    p=argparse.ArgumentParser();p.add_argument('action',choices=['before','after','commit','report','selftest'])
    p.add_argument('--state',type=pathlib.Path);p.add_argument('--arm',type=int,default=40)
    p.add_argument('--kind',default='');p.add_argument('--job',default='');p.add_argument('--token-age',type=float)
    p.add_argument('--status',type=int);p.add_argument('--latency',type=float);p.add_argument('--retry-after',default='')
    p.add_argument('--valid',action='store_true');p.add_argument('--bytes',type=int,default=0);p.add_argument('--rows',type=int,default=0)
    a=p.parse_args()
    if a.action=='selftest':selftest();return
    if not a.state:p.error('state required')
    s=load(a.state,a.arm)
    if a.action=='report':print(json.dumps(report(s,time.time())));return
    if a.action=='before':
        time.sleep(wait(s,time.time(),a.kind));begin(s,a.kind,time.time(),a.job,a.token_age)
    elif a.action=='after':finish(s,a.kind,a.status,a.latency,time.time(),a.retry_after,a.valid,a.bytes)
    else:commit(s,a.job,a.rows)
    save(a.state,s)
if __name__=='__main__':main()
