"""Real process termination test with an isolated local SQLite and a real verified manifest."""
import pathlib,sys,tempfile,subprocess,time,json
from ANA_COLLECTOR_09_REV06 import D,O,DB,Checkpoint,verified_manifest,reconcile
from ANA_COLLECTOR_09_REV07 import JOB,now,record
def child(path,payload):
    q=Checkpoint(path)
    job=json.loads(payload)
    q.add([job])
    assert q.promote(JOB,dict(route_valid=True,period_semantics_verified=True,authorized=True))
    assert q.claim(1,JOB)
    print('CLAIMED',flush=True)
    time.sleep(120)
def main():
    ev=dict(at=now(),production=False,test='isolated_process_termination_with_real_manifest')
    source=Checkpoint(DB)
    try:
        row=source.db.execute('SELECT payload FROM jobs WHERE id=?',(JOB,)).fetchone()
    finally:source.close()
    with tempfile.TemporaryDirectory(prefix='NRDGV_REV07_RECOVERY_') as t:
        db=pathlib.Path(t)/'fixture.sqlite'
        p=subprocess.Popen([sys.executable,'-B',__file__,'--child',str(db),row[0]],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            assert p.stdout.readline().strip()=='CLAIMED'
            p.kill();p.communicate(timeout=10)
            ev['terminated_exit_code']=p.returncode
            q=Checkpoint(db)
            try:
                ev['state_before_reopen_reconcile']=q.db.execute('SELECT state FROM jobs WHERE id=?',(JOB,)).fetchone()[0]
                assert ev['state_before_reopen_reconcile']=='IN_FLIGHT'
                reconcile(q)
                ev['after_reconcile']=q.db.execute('SELECT state,attempts FROM jobs WHERE id=?',(JOB,)).fetchone()
                assert ev['after_reconcile']==('ACQUIRED_UNVERIFIED_COVERAGE',1)
                assert not q.claim(1,JOB)
                ev['duplicate_claim_rejected']=True
                ev['integrity']=q.db.execute('PRAGMA integrity_check').fetchone()[0]
            finally:q.close()
        finally:
            if p.poll() is None:p.kill();p.communicate()
    ev['fixture_removed']=not pathlib.Path(t).exists()
    ev['result']='PASS_ISOLATED_REAL_TERMINATION_MANIFEST_RECONCILIATION';ev['ended_at']=now()
    path=D/('EVIDENCIA_RECUPERACAO_ANA09_REV07_'+now()[0:19].replace(':','').replace('-','').replace('T','-')+'.json')
    print(json.dumps(ev|{'path':str(path),'sha256':record(path,ev)}))
if __name__=='__main__':
    if len(sys.argv)>1:child(sys.argv[2],sys.argv[3])
    else:main()
