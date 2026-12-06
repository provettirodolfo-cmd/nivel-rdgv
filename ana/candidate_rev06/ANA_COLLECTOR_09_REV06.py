"""Durable GV-only homologation coordinator. No scheduler or production release.
Default command initializes a local candidate checkpoint without network.
"""
import argparse,datetime as dt, pathlib,json,os,hashlib,gzip,subprocess,tempfile,msvcrt,collections
from ANA_RECONCILE_QUEUE_09_REV06 import D,O,Checkpoint,prepare,canonical
from ANA_VALIDATE_JOB_09_REV06 import validate
STATE=pathlib.Path(os.environ['LOCALAPPDATA'])/'NRDGV_ANA09_REV06'
DB=STATE/'checkpoint.sqlite'
def sha(b):return hashlib.sha256(b).hexdigest()
def verified_manifest(job_id,archive=O):
    manifests=[]
    for p in sorted((archive/'manifests'/job_id).glob('*.json')):
        b=p.read_bytes();m=json.loads(b)
        assert sha(b)==p.stem and m['job_id']==job_id
        r=m['raw'];z=(archive/r['path']).read_bytes()
        assert sha(z)==r['sha256'] and sha(gzip.decompress(z))==r['sha256_uncompressed']
        for part in m['partitions']:
            assert sha((archive/part['path']).read_bytes())==part['sha256']
        assert m['readback'] and m['restoration']
        manifests.append(m)
    if len(manifests)>1:raise RuntimeError('MULTIPLE_MANIFESTS_RECONCILE')
    return manifests[0] if manifests else None
def initialize(q):
    p=sorted(O.glob('INDICE_FILA_ESTACOES_ANA09_REV06_*.json'))[-1]
    idx=json.loads(p.read_bytes()); c=json.loads((D/'02_CATALOGO_ROTAS_ANA_REV02.json').read_bytes())
    assert idx['stations'][0]['station']=='56850000'
    jobs,discovery=prepare(idx['stations'][0],c,dt.date.today().isoformat())
    q.add(jobs)
    with q.db:
        q.db.execute('CREATE TABLE IF NOT EXISTS discovery(product TEXT, reason TEXT, start TEXT NOT NULL, end TEXT NOT NULL, PRIMARY KEY(product,reason,start,end))')
        q.db.executemany('INSERT OR IGNORE INTO discovery VALUES(?,?,?,?)',[(p,r,a or '',b or '') for p,r,a,b in discovery])
    return p.name,len(jobs)
def reconcile(q):
    q.recover()
    for (job_id,) in q.db.execute("SELECT id FROM jobs WHERE state='RECONCILE_REQUIRED'").fetchall():
        m=verified_manifest(job_id)
        if m:q.resolve(job_id,m,True)
        # No blind retry: missing manifest is not proof of no server-side completion.
def report(q,index,n):
    return dict(at=dt.datetime.now().astimezone().isoformat(),result='LOCAL_CHECKPOINT_READY_FOR_BOUNDED_HOMOLOGATION',production=False,index=index,gv_candidates=n,states=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state')),discovery=q.db.execute('SELECT count(*) FROM discovery').fetchone()[0],coverage='NOT_VERIFIED',checkpoint=str(DB))
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--validate-only',action='store_true')
    args=parser.parse_args()
    STATE.mkdir(exist_ok=True)
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            q=Checkpoint(DB)
            try:
                index,n=initialize(q);reconcile(q)
                if args.validate_only:
                    rows=q.db.execute("SELECT payload FROM jobs WHERE state='REVIEW_DISCOVERY' AND rank=1 ORDER BY id").fetchall()
                    job=next(json.loads(p) for (p,) in rows if json.loads(p)['product']=='HidroinfoanaSerieTelemetricaAdotada' and json.loads(p)['start']=='2026-12-04')
                    validate(job)
                    with tempfile.TemporaryDirectory(prefix='NRDGV_REV06_COORD_') as t:
                        t=pathlib.Path(t);f=t/'job.json';f.write_text(canonical(job),encoding='utf-8')
                        worker=t/'ANA_WORKER_09_REV06.ps1';worker.write_bytes((D/worker.name).read_bytes())
                        p=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-File',str(worker),'-JobFile',str(f),'-ValidateOnly'],capture_output=True,timeout=30)
                        assert p.returncode==0
                        v=json.loads(p.stdout);assert v['result']=='PASS_VALIDATE_ONLY'
                out=report(q,index,n)
                if args.validate_only:out['worker_validation']=v
                out['db_integrity']=q.db.execute('PRAGMA integrity_check').fetchone()[0]
                print(json.dumps(out,ensure_ascii=True),flush=True)
                # Retain local checkpoint as legitimate deliverable; no SQLite sync.
                (STATE/'checkpoint_status.json').write_text(json.dumps(out,ensure_ascii=True,indent=2),encoding='utf-8')
            finally:q.close()
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
