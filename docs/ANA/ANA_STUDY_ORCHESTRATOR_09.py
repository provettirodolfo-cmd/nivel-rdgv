"""Serial study orchestration. Explicit online flag; fail closed on material gates."""
import argparse,json,msvcrt,re,subprocess,sys,time,tempfile,pathlib
from ANA_COLLECTOR_09_REV06 import STATE,verified_manifest
from ANA_ADAPTER_09_REV08 import D
from ANA_STUDY_09_CANDIDATE import load,report
from ANA_STUDY_PREFLIGHT_09 import inspect
BASE=(40,60,20,30)
CONTROL='ee2fd0c58bff557284abea9045c03a0997d014bd9f7729fa69091279886a9af4'
def schedule(repeats):
    # Balanced order across four replicates; first starts at 40.
    orders=((40,60,30,20),(60,20,40,30),(20,30,60,40),(30,40,20,60))
    return [(r+1,a) for r in range(repeats) for a in orders[r%4]]
def decision(s,gate):
    if s['inflight']:return 'STOP_INFLIGHT'
    if s['phase']=='REVIEW':return 'STOP_REVIEW'
    if s['phase']=='RECOVERY':return 'PROBE'
    if not gate['ready']:return 'STOP_CHECKPOINT'
    if s['phase']=='COMPLETE':return 'NEXT'
    if s['phase']=='COLLECT':return 'COLLECT'
    raise ValueError('UNKNOWN_PHASE')
def comparable(s):
    # Freeze elapsed denominator at last observed response, not report invocation.
    end=s['last_end'] or time.time()
    if s['phase'] in ('RECOVERY','REVIEW'):end=time.time()
    return report(s,end)
def drive_arm(read,gate,invoke,limit=0):
    steps=0
    while not limit or steps<limit:
        s=read();action=decision(s,gate())
        if action not in ('PROBE','COLLECT'):return action
        before=len(s['events'])
        rc=invoke(action);steps+=1
        after=read()
        if len(after['events'])==before:return 'STOP_NO_PROGRESS'
        if rc and after['phase']!='RECOVERY':return 'STOP_EXECUTION'
        # Do not resume a data job after a failed request unless its checkpoint is reconciled.
    return 'STOP_STEP_LIMIT'
def selftest():
    from ANA_STUDY_09_CANDIDATE import initial
    s=initial();g={'ready':True}
    def fake(action):
        s['events'].append({})
        if action=='COLLECT':s['phase']='RECOVERY'
        else:s['phase']='COMPLETE'
        return 0
    assert drive_arm(lambda:s,lambda:g,fake)=='NEXT'
    s=initial();assert drive_arm(lambda:s,lambda:g,lambda _:0)=='STOP_NO_PROGRESS'
    assert decision(s,{'ready':False})=='STOP_CHECKPOINT'
    s['phase']='RECOVERY';assert decision(s,{'ready':False})=='PROBE'
    s['phase']='REVIEW';assert decision(s,g)=='STOP_REVIEW'
    s['inflight']={'kind':'AUTH'};assert decision(s,g)=='STOP_INFLIGHT'
    seq=schedule(4);assert len(seq)==16
    for pos in range(4):assert len({seq[r*4+pos][1] for r in range(4)})==4
    print(json.dumps({'result':'PASS_OFFLINE','tests':['recovery_loop','no_progress','checkpoint','probe_during_reconciliation','review','inflight','balanced_order'],'network_requests':0}))
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--study-id',default='AVAIL01');p.add_argument('--repeats',type=int,choices=(1,2,3,4),default=4)
    p.add_argument('--online',action='store_true');p.add_argument('--selftest',action='store_true')
    p.add_argument('--max-steps-per-arm',type=int,default=0)
    a=p.parse_args()
    if a.selftest:selftest();return
    assert re.fullmatch('[A-Za-z0-9_-]{1,24}',a.study_id)
    assert a.max_steps_per_arm>=0
    entries=[(f'{a.study_id}_R{r:02d}',arm) for r,arm in schedule(a.repeats)]
    def path(sid,arm):return STATE/f'study_{sid}_{arm}.json'
    if not a.online:
        print(json.dumps({'result':'STATUS_ONLY','preflight':inspect(),'schedule':[dict(study_id=sid,arm=arm,**{'report':comparable(load(path(sid,arm),arm))}) for sid,arm in entries]}));return
    with (STATE/'study_orchestrator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            m=verified_manifest(CONTROL)
            assert m and m['station']=='56850000' and m['classification']=='USEFUL'
            # Never switch arms while a previous state has an unresolved failure.
            for sid,arm in entries:
                sp=path(sid,arm)
                def read():return load(sp,arm)
                def invoke(action):
                    # Preserve spacing even across arm/round transitions.
                    previous=[load(path(x,y),y)['last_start'] for x,y in entries if path(x,y).exists()]
                    precheck=STATE/'study_PRECHECK_REV10_40.json'
                    if precheck.exists():previous.append(load(precheck,40)['last_start'])
                    last=max((t for t in previous if t is not None),default=0)
                    if not read()['events']:time.sleep(max(0,last+60-time.time()))
                    script='ANA_RECOVERY_GV_STUDY_09_CANDIDATE.py' if action=='PROBE' else 'ANA_COORDINATOR_GV_STUDY_09_CANDIDATE.py'
                    cmd=[sys.executable,'-B',str(D/script),'--arm',str(arm),'--study-id',sid]
                    if action=='PROBE':cmd+=['--control-job-id',CONTROL]
                    return subprocess.run(cmd,check=False).returncode
                result=drive_arm(read,inspect,invoke,a.max_steps_per_arm)
                print(json.dumps({'study_id':sid,'result':result,'metrics':comparable(read())}),flush=True)
                if result!='NEXT':return
            print(json.dumps({'result':'STUDY_COMPLETE','production':False}),flush=True)
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
