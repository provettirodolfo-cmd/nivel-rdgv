"""One bounded read-only recovery probe using a verified historical GV manifest.
No requeue, no write to master archive, no bypass of a REVIEW or checkpoint gate.
"""
import argparse,json,msvcrt,pathlib,subprocess,tempfile,time,re
from ANA_COLLECTOR_09_REV06 import STATE,verified_manifest
from ANA_ADAPTER_09_REV08 import D,adapter,catalog
from ANA_STUDY_09_CANDIDATE import load,report
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--control-job-id',required=True)
    ap.add_argument('--arm',type=int,choices=(20,30,40,60),default=40)
    ap.add_argument('--study-id',default='ROUND01')
    ap.add_argument('--validate-only',action='store_true')
    a=ap.parse_args()
    assert re.fullmatch(r'[A-Za-z0-9_-]{1,40}',a.study_id)
    assert re.fullmatch(r'[0-9a-f]{64}',a.control_job_id)
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            m=verified_manifest(a.control_job_id)
            assert m and m['station']=='56850000' and m['classification']=='USEFUL','CONTROL_NOT_VERIFIED'
            job=adapter(catalog(),m['namespace'],m['station'],m['product'],m['start'],m['end'],m['route'].split('/')[-1])
            assert job['job_id']==a.control_job_id
            sp=STATE/('study_'+a.study_id+'_'+str(a.arm)+'.json')
            if not a.validate_only:
                st=load(sp,a.arm);assert st['phase']=='RECOVERY' and not st['inflight'],'RECOVERY_NOT_AUTHORIZED'
                # Same control for all probes in an episode.
                previous=[e['job'] for e in st['events'] if e['kind'].startswith('PROBE:') and e['start']>=st['outage']['first_failure']]
                assert not previous or all(x==a.control_job_id for x in previous),'CONTROL_CHANGED'
            with tempfile.TemporaryDirectory(prefix='NRDGV_STUDY_PROBE_') as tmp:
                t=pathlib.Path(tmp);f=t/'job.json';f.write_text(json.dumps(job),encoding='utf-8')
                w=t/'ANA_WORKER_09_STUDY_CANDIDATE.ps1';w.write_bytes((D/w.name).read_bytes())
                cmd=['powershell.exe','-NoProfile','-NonInteractive','-File',str(w),'-JobFile',str(f),'-RecoveryProbe','-Arm',str(a.arm),'-StudyId',a.study_id]
                result=subprocess.run(cmd+(['-ValidateOnly'] if a.validate_only else []),capture_output=True,timeout=600)
                if result.returncode!=0:
                    try:
                        safe=json.loads(result.stdout);print(json.dumps({k:safe.get(k) for k in ('stage','auth_status','exception_type','inner_type','line','result')}),flush=True)
                    except (ValueError,TypeError):print('WORKER_DIAGNOSTIC_UNAVAILABLE',flush=True)
                    if a.validate_only:print(result.stderr.decode(errors='replace').strip())
                assert result.returncode==0,'PROBE_EXECUTION_FAILED'
                print(result.stdout.decode(errors='replace').strip())
            if not a.validate_only:print(json.dumps(report(load(sp,a.arm),time.time())))
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
