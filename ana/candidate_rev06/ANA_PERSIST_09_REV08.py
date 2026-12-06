"""Additive ANA-09 archive writer. Existing raw and manifests are immutable."""
import sys, pathlib, datetime, json, gzip, re, hashlib, shutil, sqlite3
from ANA_ADAPTER_09_REV08 import adapter
from ANA_STORAGE_06_REV01 import immutable
ROOT=pathlib.Path(__file__).resolve().parents[2]
O=ROOT/'originais/BANCO_MESTRE_ANA/lotes/ANA-09'
def enc(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def sha(b):return hashlib.sha256(b).hexdigest()
def zipped(b):return gzip.compress(b,mtime=0)
def commit(meta,raw,archive=O,check_capacity=True):
    catalog=json.loads((ROOT/'docs/ANA/02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    job=adapter(catalog,meta['namespace'],meta['station'],meta['product'],meta['start'],meta['end'],meta['route'].split('/')[-1])
    if any(meta[k]!=job[k] for k in ('job_id','route','parameters')):raise ValueError('JOB_CONTRACT')
    if len(raw)>=100_000_000:raise ValueError('RAW_SIZE')
    if re.search(rb'(?i)"(?:access_token|accesstoken|refresh_token|password|senha|authorization|secret)"\s*:',raw):raise ValueError('SECRET_GUARD')
    if check_capacity:
        assert meta['quota']['available_conservative_bytes']>10_000_000_000
        assert shutil.disk_usage('C:/').free>50_000_000_000
    h=sha(raw); rel='raw/'+h+'.json.gz'; files={rel:zipped(raw)}
    try: body=json.loads(raw); items=body.get('items') if isinstance(body,dict) else None
    except (ValueError,UnicodeError):body=None;items=None
    status=body.get('status') if isinstance(body,dict) else None
    cls='HTTP_'+str(meta['http']); rows=[]
    if meta['http']==200:
        cls='ENVELOPE_NOT_VERIFIED'
        if isinstance(items,list) and all(isinstance(x,dict) for x in items):
            cls='USEFUL' if items else 'EMPTY_RESPONSE_NOT_ABSENCE'
            def match(x):
                v=str(x.get('codigoestacao',''))
                if meta['namespace']=='HIDROSAT':return v==meta['station']
                return v.isdecimal() and int(v)==int(meta['station'])
            if items and not all(match(x) for x in items):cls='STATION_MISMATCH'
            elif items and status is not None and not (str(status).startswith('200') or status=='OK'):cls='APPLICATION_STATUS_REVIEW'
            if cls=='USEFUL':rows=items
    groups={}
    for i,x in enumerate(rows):
        t=x.get('Data_Hora_Medicao') if meta['product'].startswith('HidroinfoanaSerieTelemetrica') else x.get('Data_Hora_Dado')
        y=t[:4] if isinstance(t,str) and re.match(r'^\d{4}-\d\d-\d\d',t) else 'UNKNOWN'
        groups.setdefault(y,[]).append({'source':'ANA','namespace':meta['namespace'],'station':meta['station'],'product':meta['product'],'raw_sha256':h,'row_no':i,'identity_status':'NATIVE_IDENTITY_NOT_VERIFIED','original_time':t,'timezone':'NOT_VERIFIED','payload':x})
    parts=[]
    for y,rr in sorted(groups.items()):
        b=zipped(b''.join(enc(row)+b'\n' for row in rr))
        # Path-safe station component; preserve exact station in every row.
        code=meta['station'] if re.fullmatch(r'[0-9]+',meta['station']) else 'ID_'+sha(meta['station'].encode())
        p=f"normalized/{meta['product']}/{y}/{code}/{sha(b)}.jsonl.gz"
        files[p]=b;parts.append({'path':p,'sha256':sha(b),'bytes':len(b),'rows':len(rr)})
    if check_capacity:
        total=sum(p.stat().st_size for p in archive.rglob('*') if p.is_file())
        assert total+sum(map(len,files.values()))+65536<100_000_000_000
        assert meta['quota']['available_conservative_bytes']>sum(map(len,files.values()))+10_000_000_000
    for p,b in files.items():immutable(archive/p,b)
    assert gzip.decompress((archive/rel).read_bytes())==raw
    restored=sorted([json.loads(line) for p in parts for line in gzip.decompress((archive/p['path']).read_bytes()).splitlines()],key=lambda r:r['row_no'])
    assert [r['payload'] for r in restored]==rows
    with sqlite3.connect(':memory:') as db:
        db.execute('CREATE TABLE lineage(raw_sha TEXT,row_no INT,PRIMARY KEY(raw_sha,row_no))')
        db.executemany('INSERT OR IGNORE INTO lineage VALUES(?,?)',[(h,r['row_no']) for r in restored]*2)
        assert db.execute('SELECT count(*) FROM lineage').fetchone()[0]==len(rows)
    dates=sorted({str(x['original_time']) for x in restored})
    observed_dates=sorted({t[:10] for t in dates if re.match(r'^\d{4}-\d\d-\d\d',t)})
    range_check='NOT_APPLICABLE'
    if meta['product'].startswith('HidroinfoanaSerieTelemetrica'):
        range_check='WITHIN_REQUESTED_INTERVAL' if observed_dates and all(meta['start']<=x<=meta['end'] for x in observed_dates) else 'RANGE_REVIEW_REQUIRED'
    manifest={**meta,'observed_calendar_dates':observed_dates,'range_check':range_check,'classification':cls,'application_status':status,'raw':{'path':rel,'sha256_uncompressed':h,'bytes_uncompressed':len(raw),'sha256':sha(files[rel]),'bytes':len(files[rel])},'partitions':parts,'native_items':len(rows),'native_dates':dates,'readback':True,'restoration':True,'coverage_status':'NOT_VERIFIED','local_index_test':'PASS_LINEAGE_ONLY'}
    b=enc(manifest);p=archive/'manifests'/meta['job_id']/(sha(b)+'.json')
    immutable(p,b);assert p.read_bytes()==b
    return {'classification':cls,'native_items':len(rows),'native_dates':dates,'manifest':str(p.relative_to(archive)),'raw_sha256':h,'raw_bytes':len(raw)}
if __name__=='__main__':
    meta=json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
    print(json.dumps(commit(meta,pathlib.Path(sys.argv[2]).read_bytes()),ensure_ascii=True))
