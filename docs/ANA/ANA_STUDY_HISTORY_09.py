"""Reconstruct observed recovery episodes from immutable watchdog events.
No network access. Restart/abandonment is censoring, never a confirmed recovery.
"""
import argparse,datetime as dt,json,pathlib,statistics
from ANA_ADAPTER_09_REV08 import O
def seconds(a,b):return (dt.datetime.fromisoformat(b)-dt.datetime.fromisoformat(a)).total_seconds()
def episodes(events):
    out=[]; current=None
    for e in sorted(events,key=lambda x:dt.datetime.fromisoformat(x['at'])):
        state=e.get('state')
        if state=='PACE_ROLLBACK':
            if current:
                current['censored_at']=e['at'];out.append(current)
            current=dict(failure=e['at'],pause_seconds=e.get('delay_seconds'),reason=e.get('reason'),product=e.get('product'),first_valid=None,confirmed=None,probes=[],start_source='PACE_ROLLBACK')
        elif state=='PROBE_RESULT':
            if current is None:
                current=dict(failure=None,pause_seconds=None,reason=None,product=None,first_valid=None,confirmed=None,probes=[],start_source='UNKNOWN')
            current['probes'].append(dict(at=e['at'],http=e.get('http'),valid=e.get('valid')))
            if e.get('valid') and current['first_valid'] is None:current['first_valid']=e['at']
        elif state=='API_RECOVERED':
            if current:
                current['confirmed']=e['at'];out.append(current);current=None
        elif state=='PACE_START' and current:
            current['censored_at']=e['at'];out.append(current);current=None
    if current:out.append(current)
    for x in out:
        x['first_return_seconds']=seconds(x['failure'],x['first_valid']) if x['failure'] and x['first_valid'] else None
        x['confirmed_seconds']=seconds(x['failure'],x['confirmed']) if x['failure'] and x['confirmed'] else None
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument('--output',type=pathlib.Path);p.add_argument('--selftest',action='store_true');a=p.parse_args()
    if a.selftest:
        ev=[dict(at='2026-12-01T18:13:10-03:00',state='PACE_ROLLBACK',delay_seconds=30),dict(at='2026-12-01T18:33:18-03:00',state='PROBE_RESULT',valid=True,http=200),dict(at='2026-12-01T18:34:24-03:00',state='API_RECOVERED')]
        x=episodes(ev)[0];assert x['first_return_seconds']==1208 and x['confirmed_seconds']==1274
        assert episodes(ev[:2])[0]['confirmed_seconds'] is None
        print('HISTORY_TEST_PASS');return
    import hashlib
    files=sorted((O/'watchdog'/'events').glob('*.json'));events=[];bad=[]
    for f in files:
        b=f.read_bytes()
        if hashlib.sha256(b).hexdigest()!=f.stem:bad.append(f.name);continue
        e=json.loads(b)
        if 'at' in e:events.append(e)
    es=episodes(events);valid=[e['confirmed_seconds'] for e in es if e['confirmed_seconds'] is not None]
    result=dict(source_files=len(files),hash_mismatch=bad,event_count=len(events),episodes=es,complete_count=len(valid),median_confirmed_seconds=statistics.median(valid) if valid else None,causality='NOT_VERIFIED',actual_interval='NOT_VERIFIED',network_requests=0)
    if a.output:
        if a.output.exists():raise FileExistsError(a.output)
        a.output.write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k!='episodes'}))
if __name__=='__main__':main()
