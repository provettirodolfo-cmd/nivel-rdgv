"""Rebuildable local ANA telemetry V2 logical identity candidate; raw immutable.
No V1/V2 equivalence, no production release, no coverage claim."""
import pathlib,sqlite3,json,gzip,hashlib,datetime as dt,os,msvcrt,tempfile,contextlib
from ANA_COLLECTOR_09_REV06 import D,O,STATE,verified_manifest
from ANA_COLLECTOR_09_REV07 import record
PRODUCTS={'HidroinfoanaSerieTelemetricaAdotada','HidroinfoanaSerieTelemetricaDetalhada'}
def enc(x):return json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def sha(b):return hashlib.sha256(b).hexdigest()
def rebuild(target):
    fd,tmp=tempfile.mkstemp(prefix='NRDGV_REV10_ID_',suffix='.sqlite',dir=STATE);os.close(fd)
    totals={}; fields=set(); manifests=[]
    try:
        with contextlib.closing(sqlite3.connect(tmp)) as c:
            c.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE observations(product TEXT,route TEXT,namespace TEXT,station TEXT,native_time TEXT,field TEXT,revision_hash TEXT,PRIMARY KEY(product,route,namespace,station,native_time,field,revision_hash)) WITHOUT ROWID;
            CREATE TABLE lineage(product TEXT,route TEXT,namespace TEXT,station TEXT,native_time TEXT,field TEXT,revision_hash TEXT,raw_sha TEXT,row_no INTEGER,manifest TEXT,PRIMARY KEY(raw_sha,row_no,field,manifest),FOREIGN KEY(product,route,namespace,station,native_time,field,revision_hash) REFERENCES observations) WITHOUT ROWID;
            """)
            for p in sorted((O/'manifests').rglob('*.json')):
                m=json.loads(p.read_bytes())
                if m.get('product') not in PRODUCTS or m.get('classification')!='USEFUL' or m.get('station')!='56850000' or not m.get('route','').endswith('/v2'):continue
                assert verified_manifest(m['job_id'])==m
                rel=p.relative_to(O).as_posix();manifests.append(rel)
                product=m['product']; counts=totals.setdefault(product,dict(rows=0,fields=0,manifests=0));counts['manifests']+=1
                for part in m['partitions']:
                    b=(O/part['path']).read_bytes();assert sha(b)==part['sha256']
                    for line in gzip.decompress(b).splitlines():
                        row=json.loads(line);v=row['payload'];t=v['Data_Hora_Medicao']
                        assert isinstance(t,str) and t==row['original_time'] and str(v['codigoestacao']).lstrip('0')=='56850000'
                        counts['rows']+=1
                        for field,value in v.items():
                            if field in ('codigoestacao','Data_Hora_Medicao','Data_Atualizacao'):continue
                            fields.add((product,field))
                            k=(product,m['route'],m['namespace'],m['station'],t,field,sha(enc([v.get('Data_Atualizacao'),value])))
                            c.execute('INSERT OR IGNORE INTO observations VALUES(?,?,?,?,?,?,?)',k)
                            c.execute('INSERT OR IGNORE INTO lineage VALUES(?,?,?,?,?,?,?,?,?,?)',k+(row['raw_sha256'],row['row_no'],rel))
                            counts['fields']+=1
            for prod,x in totals.items():
                x['unique_field_revisions']=c.execute('SELECT count(*) FROM observations WHERE product=?',(prod,)).fetchone()[0]
                x['native_field_keys']=c.execute('SELECT count(*) FROM (SELECT DISTINCT route,namespace,station,native_time,field FROM observations WHERE product=?)',(prod,)).fetchone()[0]
                x['lineage_links']=c.execute('SELECT count(*) FROM lineage WHERE product=?',(prod,)).fetchone()[0]
                x['exact_repeated_field_revisions']=x['fields']-x['unique_field_revisions']
            assert c.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
            assert not c.execute('PRAGMA foreign_key_check').fetchall()
            c.commit()
        os.replace(tmp,target)
        with contextlib.closing(sqlite3.connect(target.as_uri()+'?mode=ro',uri=True)) as c:
            assert c.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
            yearly=c.execute("SELECT product,substr(native_time,1,4),count(*) FROM observations GROUP BY 1,2 ORDER BY 1,2").fetchall()
        return dict(at=dt.datetime.now().astimezone().isoformat(),result='PASS_REBUILD_CANDIDATE_V2_FIELD_IDENTITY',coverage='NOT_VERIFIED',cross_version_equivalence='NOT_VERIFIED',runtime_integration='NOT_VERIFIED',target=str(target),sha256=sha(target.read_bytes()),totals=totals,yearly_field_revisions=yearly,manifest_paths=manifests,field_names=sorted(fields),lineage_preserved=True)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def main():
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            result=rebuild(STATE/'native_identity_rev10.sqlite')
            p=D/('EVIDENCIA_IDENTIDADE_NATIVA_ANA09_REV10_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
            print(json.dumps(dict(result=result,evidence=str(p),sha256=record(p,result)),ensure_ascii=True),flush=True)
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
