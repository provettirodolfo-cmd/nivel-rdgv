"""Reconcile the observed backwards DIAS_2 response without rewriting native archives."""
import datetime as dt,json,pathlib,msvcrt
from ANA_COLLECTOR_09_REV06 import D,O,STATE,DB,Checkpoint,verified_manifest,canonical
from ANA_COLLECTOR_09_REV07 import now,record
JOB='57f847e82a2cbd8cdac53c93cca4b8e6c8fa94ade6fd65e839749e0930148d86'
def main():
    m=verified_manifest(JOB)
    assert m and m['classification']=='USEFUL' and m['http']==200 and m['parameters']['Range Intervalo de busca']=='DIAS_2'
    dates=sorted(set(t[:10] for t in m['native_dates']))
    assert dates==['2026-11-16','2026-11-17']
    missing={}
    for a in dates:
        expected={a+' '+str(dt.timedelta(minutes=i*15)).zfill(8)+'.0' for i in range(96)}
        actual={x for x in m['native_dates'] if x.startswith(a)}
        assert actual<=expected
        missing[a]=sorted(expected-actual)
    assert len(missing[dates[0]])==8 and not missing[dates[1]]
    p=next((O/'manifests'/JOB).glob('*.json'))
    with (STATE/'coordinator.lock').open('a+b') as lock:
        lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        try:
            q=Checkpoint(DB)
            try:
                idx=sorted(O.glob('INDICE_FILA_ESTACOES_ANA09_REV07_*.json'))[-1]
                data=json.loads(idx.read_bytes())
                v=data['stations'][0]['products'][m['product']]
                a,b=dates
                w=dict(start=a,end=b,parameters=m['parameters'],evidence=[dict(manifest=p.relative_to(O).as_posix(),classification='USEFUL',native_items=m['native_items'],range_semantics='OBSERVED_BACKWARD_INCLUSIVE',requested_start=m['start'],requested_end=m['end'],job_id=JOB)],verified_useful=True,missing_expected_15min=missing,coverage='NOT_VERIFIED',range_contract='DIAS_2_ANCHOR_END_OBSERVED_ONLY')
                assert not any(x['start']==a and x['end']==b for x in v['observed_windows'])
                v['observed_windows'].append(w)
                v['useful_windows']=sum(x['verified_useful'] for x in v['observed_windows'])
                v['unresolved_observed_windows']=sum(not x['verified_useful'] for x in v['observed_windows'])
                v['coverage']='N/D'
                v.setdefault('range_discovery',[]).append({'job_id':JOB,'state':'OBSERVED_BACKWARD_INCLUSIVE','actual_start':a,'actual_end':b,'nominal_start':m['start'],'nominal_end':m['end'],'missing_expected_15min':missing,'other_ranges':'NOT_VERIFIED','timezone':'NOT_VERIFIED'})
                with q.db:
                    r=q.db.execute("SELECT id,state,attempts FROM jobs WHERE rank=1 AND json_extract(payload,'$.product')=? AND json_extract(payload,'$.start')=? AND json_extract(payload,'$.end')=?",(m['product'],a,a)).fetchone()
                    assert r and r[1:]==('REVIEW_DISCOVERY',0)
                    assert q.db.execute("UPDATE jobs SET state='REVIEW_PARTIAL_RANGE',evidence=? WHERE id=?",(canonical({'range_job':JOB,'observed_date':a,'missing_expected_15min':missing[a],'observed_items':88,'no_blind_full_day_retry':True}),r[0])).rowcount==1
                    q.db.execute("INSERT OR IGNORE INTO discovery VALUES(?,?,?,?)",(m['product'],'PARTIAL_RANGE_8_EXPECTED_TIMESTAMPS_NOT_RETURNED',a,a))
                    q.db.execute("INSERT OR IGNORE INTO discovery VALUES(?,?,?,?)",(m['product'],'DIAS_2_BACKWARD_INCLUSIVE_OTHER_RANGES_NOT_VERIFIED',a,b))
                target=O/('INDICE_FILA_ESTACOES_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                h=record(target,data)
                ev=dict(at=now(),result='PASS_OBSERVED_RANGE_RECONCILIATION',production=False,coverage='NOT_VERIFIED',manifest=p.relative_to(O).as_posix(),requested_start=m['start'],requested_end=m['end'],observed_start=a,observed_end=b,missing_expected_15min=missing,records=m['native_items'],index=str(target),index_sha256=h,states=dict(q.db.execute('SELECT state,count(*) FROM jobs GROUP BY state')),db_integrity=q.db.execute('PRAGMA integrity_check').fetchone()[0])
                path=D/('EVIDENCIA_RECONCILIACAO_RANGE_ANA09_REV07_'+dt.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
                print(json.dumps(ev|{'evidence':str(path),'sha256':record(path,ev)}),flush=True)
            finally:q.close()
        finally:lock.seek(0);msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
if __name__=='__main__':main()
