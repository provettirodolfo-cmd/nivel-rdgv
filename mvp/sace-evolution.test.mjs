import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {STATIONS,SOURCE_URL} from './stations.mjs';
import {CONTRACT,REPORT_URL,parseDwrHtml,parseReport,decideReading} from './sace-core.mjs';
import {evidenceDigest,ingestOfficialReadings} from './sace-ingest.mjs';
import {publicSaceHistory,publicSaceSnapshot} from './sace-public.mjs';

const NOW=Date.parse('2026-11-19T13:00:00Z');
function d1(){
 const db=new DatabaseSync(':memory:');
 for(const file of ['0001_mvp.sql','0002_sace_official.sql','0003_sace_evolution.sql'])
  db.exec(readFileSync(new URL('./migrations/'+file,import.meta.url),'utf8'));
 const wrap=sql=>{
  const stmt=db.prepare(sql),bind=args=>({
   first:async()=>stmt.get(...args)??null,
   all:async()=>({results:stmt.all(...args)}),
   run:async()=>({meta:{changes:stmt.run(...args).changes}})
  });
  return {...bind([]),bind(...args){return bind(args)}};
 };
 return {db,prepare:wrap,async batch(stmts){
  db.exec('BEGIN');
  try{for(const s of stmts)await s.run();db.exec('COMMIT')}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
}
function report(rows,{sensor='Cota (cm) GOES',variant=false}={}){
 const cells=rows.map(([date,hour,level])=>`<tr class="medicao"><td> ${date} </td><td>${hour}</td><td>${level}</td></tr>`).join('');
 const html=`<table id="tableRelatorio">${variant?'<tbody>':''}<tr><td>Data</td><td>Hora</td><td>${sensor}</td></tr>${cells}${variant?'</tbody>':''}</table>`;
 return new TextEncoder().encode('//#DWR-REPLY\ndwr.engine.remote.handleCallback("0","0",'+JSON.stringify(html)+');');
}
function base(checkedAt){
 return {schema:CONTRACT,source:'SGB/SACE',checked_at:checkedAt,stations:STATIONS.map(st=>({
   station_id:st.id,station_name:st.name,station_code:st.code_ana??null,
   source_station_id:{geojson_feature_id:'pm-'+st.id,point_id:st.id,
    dwr_method:'RelatorioService.gerarRelatorioVerDados',
    dwr_parameters:{hours:24,point_id:st.id}},
   source_url:SOURCE_URL,publication_url:REPORT_URL,checked_at:checkedAt,
   status:'unavailable',level_cm:null,observed_at:null,observed_at_raw:null,
   error_code:'NO_NUMERIC_COTA',error_detail:null
 }))};
}
async function cycle(db,rows,checkedAt,opts={}){
 const contract=base(checkedAt),bytes=report(rows,opts),
  decision=decideReading(parseReport(parseDwrHtml(new TextDecoder().decode(bytes))),'GMT-3',checkedAt);
 Object.assign(contract.stations.find(s=>s.station_id===50),
  {...decision,error_code:null,error_detail:null,evidence_sha256:await evidenceDigest(bytes),evidence_ref:'test:P2'});
 const outcome=await ingestOfficialReadings(db,contract,{rawByStation:new Map([[50,{bytes,httpStatus:200}]]),now:NOW});
 assert.equal(outcome.ok,true,JSON.stringify(outcome));
 return {outcome,contract,bytes};
}
const count=(db,table)=>db.db.prepare('SELECT count(*) AS n FROM '+table).get().n;
const read=(db,at,sensor='Cota (cm) GOES')=>db.db.prepare(
 'SELECT * FROM sace_measurement_versions WHERE station_id=50 AND source_sensor=? AND observed_at=? ORDER BY revision_no')
 .all(sensor,at);
const a='19/11/2026',t='2026-11-19T08:00:00-03:00';
test('janelas móveis e formatação não causam conflito nem revisões falsas',async()=>{
 const DB=d1();
 let x=await cycle(DB,[[a,'07:45','201'],[a,'08:00','205']],'2026-11-19T12:05:00Z');
 assert.equal(x.outcome.stations.find(s=>s.station_id===50).status,'published');
 assert.equal(count(DB,'sace_measurement_versions'),2);
 x=await cycle(DB,[[a,'07:45','201'],[a,'08:00','205'],[a,'07:30','200']],
 '2026-11-19T12:15:00Z',{variant:true});
 assert.equal(x.outcome.stations.find(s=>s.station_id===50).status,'published');
 assert.equal(count(DB,'sace_measurement_versions'),3); // only new older observation
 assert.equal(read(DB,t).length,1);
 assert.equal(count(DB,'sace_evidence'),2); // raw distinct reports retained
 x=await cycle(DB,[[a,'08:00','205'],[a,'08:10','206']],'2026-11-19T12:20:00Z');
 assert.equal(count(DB,'sace_measurement_versions'),4);
 assert.equal(read(DB,t).length,1);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,206);
 assert.equal(count(DB,'sace_station_published'),2); // selected publications, no duplicates
});
test('correção retroativa versionada altera histórico, sem mudar leitura mais recente',async()=>{
 const DB=d1();
 await cycle(DB,[[a,'08:00','205'],[a,'08:10','206']],'2026-11-19T12:10:00Z');
 await cycle(DB,[[a,'08:00','207'],[a,'08:10','206']],'2026-11-19T12:25:00Z');
 assert.deepEqual(read(DB,t).map(x=>[x.revision_no,x.level_cm]),[[1,205],[2,207]]);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,206);
 const history=await publicSaceHistory({DB},24,NOW);
 assert.equal(history.points.find(x=>x.observed_at===t).level_cm,207);
 assert.equal(count(DB,'sace_evidence'),2);
 await cycle(DB,[[a,'08:00','207'],[a,'08:10','206']],'2026-11-19T12:30:00Z',{variant:true});
 assert.equal(read(DB,t).length,2);
});
test('troca do sensor, republicação e replay antigo preservam identidade e cronologia',async()=>{
 const DB=d1();
 const old=await cycle(DB,[[a,'08:00','205']],'2026-11-19T12:05:00Z');
 await cycle(DB,[[a,'08:00','207']],'2026-11-19T12:20:00Z',{sensor:'Cota (cm) RADAR'});
 assert.equal(read(DB,t).length,1);
 assert.equal(read(DB,t,'Cota (cm) RADAR').length,1);
 assert.equal(DB.db.prepare('SELECT source_sensor FROM sace_station_published WHERE station_id=50').get().source_sensor,'Cota (cm) RADAR');
 // Older source response must not roll back the projection or create a revision.
 const status=await ingestOfficialReadings(DB,old.contract,
 {rawByStation:new Map([[50,{bytes:old.bytes,httpStatus:200}]]),now:NOW});
 assert.equal(status.ok,true);
 assert.equal(DB.db.prepare('SELECT level_cm FROM sace_station_published WHERE station_id=50').get().level_cm,207);
 assert.equal(count(DB,'sace_measurement_versions'),2);
});
test('corrupção de evidência não promove leitura nem descarta a última válida',async()=>{
 const DB=d1();
 const old=await cycle(DB,[[a,'08:00','205']],'2026-11-19T12:05:00Z');
 const changed=structuredClone(old.contract);
 changed.checked_at='2026-11-19T12:30:00Z';
 const r=changed.stations.find(x=>x.station_id===50);
 r.checked_at=changed.checked_at;r.evidence_sha256='f'.repeat(64);
 const out=await ingestOfficialReadings(DB,changed,
 {rawByStation:new Map([[50,{bytes:old.bytes,httpStatus:200}]]),now:NOW});
 assert.equal(out.stations.find(x=>x.station_id===50).reason,'EVIDENCE_SHA256_MISMATCH');
 assert.equal(count(DB,'sace_measurement_versions'),1);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,205);
});
test('migração sobre base preexistente mantém projeção e cria baseline revision 1',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./migrations/0002_sace_official.sql',import.meta.url),'utf8'));
 db.prepare(`INSERT INTO sace_station_published
 (station_id,source,observed_at,level_cm,observed_at_raw,checked_at,
 source_url,publication_url,evidence_sha256,source_sensor,time_basis,station_name,station_code,ingested_at)
 VALUES (50,'SGB/SACE',?,205,'19/11/2026 08:00','2026-11-19T12:05:00Z',?,?,'aabb',
 'Cota (cm) GOES','SACE GeoJSON fusoHorario=GMT-3','Governador Valadares','56850000','2026-11-19T12:05:00Z')`)
 .run(t,SOURCE_URL,REPORT_URL);
 db.exec(readFileSync(new URL('./migrations/0003_sace_evolution.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('./migrations/0003_sace_evolution.sql',import.meta.url),'utf8'));
 assert.equal(db.prepare('SELECT count(*) n FROM sace_measurement_versions').get().n,1);
 assert.equal(db.prepare('SELECT level_cm FROM sace_station_published WHERE station_id=50').get().level_cm,205);
});
