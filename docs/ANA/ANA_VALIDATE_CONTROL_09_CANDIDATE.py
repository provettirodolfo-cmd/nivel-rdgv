"""Validate a read-only control against a verified archived GV manifest."""
import datetime as dt,json,pathlib,sys
from ANA_ADAPTER_09_REV08 import adapter,catalog
from ANA_COLLECTOR_09_REV06 import verified_manifest
def validate_control(j):
    e=adapter(catalog(),j['namespace'],j['station'],j['product'],j['start'],j['end'],j['route'].split('/')[-1])
    if any(j.get(k)!=v for k,v in e.items()):raise ValueError('CONTRACT_MISMATCH')
    if (e['namespace'],e['station'])!=('HIDRO','56850000'):raise ValueError('GV_GATE')
    if dt.date.fromisoformat(e['end'])>=dt.date.today():raise ValueError('OPEN_DAY')
    m=verified_manifest(e['job_id'])
    if not m or m['classification']!='USEFUL' or any(m.get(k)!=e[k] for k in ('job_id','station','namespace','product','route','parameters')):raise ValueError('CONTROL_NOT_VERIFIED')
    return e
if __name__=='__main__':print(json.dumps(validate_control(json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))),ensure_ascii=True))
