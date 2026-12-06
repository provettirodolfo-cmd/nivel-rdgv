"""ANA-09 corrected range contract. No new claims of historical coverage."""
import datetime as dt,json,pathlib,sys
from ANA_DYNAMIC_QUEUE_09_REV04 import adapter as legacy,digest,canonical
ROOT=pathlib.Path(__file__).resolve().parents[2]
D=ROOT/'docs/ANA'
O=ROOT/'originais/BANCO_MESTRE_ANA/lotes/ANA-09'
RANGES=(1,2,7,14,21,30)
def adapter(catalog,ns,station,product,a,b,version=None):
    job=legacy(catalog,ns,station,product,a,b,version)
    if product.startswith('HidroinfoanaSerieTelemetrica'):
        n=(dt.date.fromisoformat(b)-dt.date.fromisoformat(a)).days+1
        if n not in RANGES:raise ValueError('RANGE_NOT_SUPPORTED')
        if n>1:
            # Data de Busca was demonstrated to be the inclusive ending day for DIAS_2.
            # The remaining ranges must be individually verified, not assumed.
            for k in job['parameters']:
                if k.startswith('Data de Busca'):job['parameters'][k]=b
            identity={k:v for k,v in job.items() if k not in ('job_id','parameters','route')}
            identity['range_contract']='ANCHOR_END_REV08'
            job['job_id']=digest(identity)
            job['range_contract']='ANCHOR_END_REV08'
    return job
def catalog():
    return json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
def validate(job):
    e=adapter(catalog(),job['namespace'],job['station'],job['product'],job['start'],job['end'],job['route'].split('/')[-1])
    if any(job.get(k)!=v for k,v in e.items()):raise ValueError('CONTRACT_MISMATCH')
    if (e['namespace'],e['station'])!=('HIDRO','56850000'):raise ValueError('GV_GATE')
    if dt.date.fromisoformat(e['end'])>=dt.date.today():raise ValueError('OPEN_DAY')
    if (O/'manifests'/e['job_id']).exists():raise ValueError('EXISTING_MANIFEST')
    return e
if __name__=='__main__':
    print(json.dumps(validate(json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))),ensure_ascii=True))
