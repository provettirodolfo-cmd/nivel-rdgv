"""Bounded service recovery check of the documented pre-data failure, separate from experiment."""
import datetime as dt,json,msvcrt,sys,subprocess,time
from ANA_COLLECTOR_09_REV06 import STATE,verified_manifest
from ANA_ADAPTER_09_REV08 import D
from ANA_STUDY_09_CANDIDATE import initial,load,report
from ANA_RHYTHM_09_CANDIDATE import save
from ANA_STUDY_PREFLIGHT_09 import inspect
JOB='2cc43b554cb188da427c7034a50adaf5963b69bc4f5a1dbed2ceb29ad89c8601'
CONTROL='ee2fd0c58bff557284abea9045c03a0997d014bd9f7729fa69091279886a9af4'
SID='PRECHECK_REV10'
def main():
    with (STATE/'study_orchestrator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            g=inspect();assert g['pending']==[dict(job_id=JOB,state='RECONCILE_REQUIRED',attempts=2,manifest=False)]
            m=verified_manifest(CONTROL);assert m and m['classification']=='USEFUL' and m['station']=='56850000'
            p=STATE/f'study_{SID}_40.json'
            if not p.exists():
                log=STATE/'REV09_2cc43b554cb1_20261206-121940'/'stdout.json'
                e=json.loads(log.read_bytes());assert e['stage']=='UNAVAILABLE' and e['auth_status']==504
                t=dt.datetime.fromisoformat(e['at']).timestamp()
                s=initial(40);s['phase']='RECOVERY'
                s['outage']=dict(first_failure=t,failed_start=t,last_good=None,arm=40,first_valid=None,confirmed=None,status=504,attempts=[dict(start=None,end=t,status=504,kind='AUTH')],historical_gap_unobserved=True)
                save(p,s)
            for _ in range(2):
                s=load(p,40)
                if s['phase']!='RECOVERY' or s['inflight']:break
                n=len(s['events'])
                proc=subprocess.run([sys.executable,'-B',str(D/'ANA_RECOVERY_GV_STUDY_09_CANDIDATE.py'),'--control-job-id',CONTROL,'--arm','40','--study-id',SID],check=False)
                s=load(p,40);print(json.dumps({'precheck':report(s,time.time()),'exit_code':proc.returncode,'events':s['events']}),flush=True)
                if proc.returncode or len(s['events'])==n:break
                if not s['events'][-1]['valid']:break
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
