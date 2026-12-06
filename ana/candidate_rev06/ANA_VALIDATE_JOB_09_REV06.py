"""Fail-closed route and period validation for bounded GV homologation.
Do not authorize production or unproved multi-day semantics.
"""
import json,sys,pathlib,datetime as dt
from ANA_RECONCILE_QUEUE_09_REV06 import D, O, adapter
def validate(job):
    c=json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    expected=adapter(c,job['namespace'],job['station'],job['product'],job['start'],job['end'],job['route'].split('/')[-1])
    if any(job.get(k)!=v for k,v in expected.items()):raise ValueError('JOB_CONTRACT_MISMATCH')
    if (job['namespace'],job['station'])!=('HIDRO','56850000'):raise ValueError('GV_GATE')
    if job['product']!='HidroinfoanaSerieTelemetricaAdotada' or job['start']!=job['end'] or job['route'].split('/')[-1]!='v2':
        raise ValueError('SEMANTICS_NOT_YET_HOMOLOGATED')
    if dt.date.fromisoformat(job['end'])>=dt.date.today():raise ValueError('OPEN_DAY')
    if (O/'manifests'/job['job_id']).exists():raise ValueError('EXISTING_MANIFEST_RECONCILE')
    return expected
if __name__=='__main__':
    try: print(json.dumps(validate(json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))),ensure_ascii=True))
    except Exception as exc:
        print('VALIDATION_REJECTED:'+type(exc).__name__,file=sys.stderr);sys.exit(1)
