import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {STATIONS,SOURCE_URL} from './stations.mjs';
import {REPORT_URL,parseReport,parseDwrHtml,decideReading} from './sace-core.mjs';
import {evidenceDigest,ingestOfficialReadings} from './sace-ingest.mjs';
import {publicSaceSnapshot} from './sace-public.mjs';

const NOW=Date.parse('2026-11-19T22:00:00Z');
const stamp=offset=>new Date(NOW+offset).toISOString();
function openDb(){
 const sql=new DatabaseSync(':memory:');
 for(const m of ['0002_sace_official.sql','0003_sace_evolution.sql'])
  sql.exec(readFileSync(new URL('./migrations/'+m,import.meta.url),'utf8'));
 const DB={
  prepare(query){
   const st=sql.prepare(query);
   const values=args=>({
    first:async()=>st.get(...args)??null,
    all:async()=>({results:st.all(...args)}),
    run:async()=>({meta:{changes:st.run(...args).changes}})
   });
   return {...values([]),bind(...args){return values(args)}};
  },
  async batch(stmts){
   sql.exec('BEGIN TRANSACTION');
   try{const output=[];for(const st of stmts)output.push(await st.run());
    sql.exec('COMMIT');return output}
   catch(e){sql.exec('ROLLBACK');throw e}
  }
 };
 return {sql,DB};
}
function raw(sensor='GV Cota (cm) GOES',value=250,hour='17:00',moved=false,reorder=false,older=200){
 const row=c=>'<tr>'+c.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const headers=reorder?['Data',sensor,'Hora']:['Data','Hora',sensor];
 const recent=reorder?['19/11/2026',String(value),hour]:['19/11/2026',hour,String(value)];
 const prior=moved?row(reorder?['19/11/2026',String(older),'16:00']:['19/11/2026','16:00',String(older)]):'';
 const html='<table id="tableRelatorio">'+row(headers)+row(recent)+prior+'</table>';
 return 'dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(html)+');';
}
async function packet(body,when=stamp(-60000)){
 const stations=STATIONS.map(st=>({
  station_id:st.id,station_name:st.name,station_code:st.code_ana??null,
  source_station_id:{geojson_feature_id:'pm-'+st.id,point_id:st.id,
   dwr_method:'RelatorioService.gerarRelatorioVerDados',
   dwr_parameters:{hours:24,point_id:st.id}},
  status:'unavailable',level_cm:null,observed_at:null,observed_at_raw:null,
  source_url:SOURCE_URL,publication_url:REPORT_URL,evidence_sha256:null,
  evidence_ref:null,error_code:null,error_detail:null,checked_at:when
 }));
 const row=stations.find(st=>st.station_id===50);
 Object.assign(row,decideReading(parseReport(parseDwrHtml(body)),'GMT-3',when));
 const bytes=new TextEncoder().encode(body);
 row.evidence_sha256=await evidenceDigest(bytes);
 row.evidence_ref='test:'+row.evidence_sha256;
 return {contract:{schema:'nivel-rdgv.official-readings.v1',source:'SGB/SACE',
  checked_at:when,stations},rawByStation:new Map([[50,{bytes,httpStatus:200}]])};
}
async function add(DB,body,when=stamp(-60000)){
 const result=await ingestOfficialReadings(DB,await packet(body,when),{now:NOW});
 return result;
}
async function ingest(DB,body,when=stamp(-60000),now=NOW){
 const {contract,rawByStation}=await packet(body,when);
 const result=await ingestOfficialReadings(DB,contract,{rawByStation,now});
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.stations.find(r=>r.station_id===50).status,'published',JSON.stringify(result));
 return result;
}
const count=(sql,table)=>sql.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;

test('janelas móveis e relatório modificado não provocam falso conflito',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw());
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true),stamp(0));
 assert.equal(count(sql,'sace_station_published'),2);
 assert.equal(count(sql,'sace_measurement_revisions'),2);
 assert.equal(count(sql,'sace_evidence'),2);
 assert.equal(count(sql,'sace_evidence_receipts'),2);
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),2);
});

test('janela DWR com hash alterado e medições idênticas não grava recibos nem projeções',async()=>{
 const {sql,DB}=openDb();
 sql.exec(`CREATE TABLE p2_write_audit(kind TEXT NOT NULL);
 CREATE TRIGGER p2_receipt_audit AFTER INSERT ON sace_evidence_receipts
 BEGIN INSERT INTO p2_write_audit(kind) VALUES('receipt'); END;
 CREATE TRIGGER p2_projection_insert_audit AFTER INSERT ON sace_station_published
 BEGIN INSERT INTO p2_write_audit(kind) VALUES('projection_insert'); END;
 CREATE TRIGGER p2_projection_update_audit AFTER UPDATE ON sace_station_published
 BEGIN INSERT INTO p2_write_audit(kind) VALUES('projection_update'); END;`);
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true));
 assert.equal(count(sql,'sace_evidence_receipts'),2);
 sql.exec('DELETE FROM p2_write_audit');
 // Mesmas duas medições, somente a ordem das colunas e o hash bruto mudaram.
 // Simula 96 slots consecutivos de 15 min com medidas oficiais idênticas.
 for(let i=0;i<96;i++){
  const at=stamp(i*15*60*1000);
  await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true,true),at,Date.parse(at));
 }
 assert.equal(count(sql,'p2_write_audit'),0);
 assert.equal(count(sql,'sace_measurement_revisions'),2);
 assert.equal(count(sql,'sace_evidence_receipts'),2);
 assert.equal(count(sql,'sace_station_published'),2);
 // D1 ainda armazena o corpo bruto; migração ao mestre Drive permanece pendente.
 assert.equal(count(sql,'sace_evidence'),2);
});

test('última consulta avança no snapshot sem regravar a medição oficial',async()=>{
 const {sql,DB}=openDb();
 const record=raw('GV Cota (cm) GOES',250,'17:00',true);
 await ingest(DB,record,stamp(-60000));
 const old=await publicSaceSnapshot({DB},NOW);
 const before=sql.prepare('SELECT checked_at FROM sace_station_published WHERE station_id=50 ORDER BY observed_at DESC LIMIT 1').get().checked_at;
 await ingest(DB,record,stamp(0));
 const current=await publicSaceSnapshot({DB},NOW);
 assert.equal(current.snapshot.checked_at,stamp(0));
 assert.equal(current.snapshot.last_query.checked_at,stamp(0));
 assert.equal(current.snapshot.reading.level_cm,250);
 assert.equal(current.snapshot.reading.observed_at,old.snapshot.reading.observed_at);
 assert.equal(sql.prepare('SELECT checked_at FROM sace_station_published WHERE station_id=50 ORDER BY observed_at DESC LIMIT 1').get().checked_at,before);
 assert.equal(count(sql,'sace_measurement_revisions'),2);
});

test('correção retroativa causa apenas um novo recibo e uma projeção delta',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true,false,200));
 const before=sql.prepare('SELECT COUNT(*) AS n FROM sace_evidence_receipts').get().n;
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true,false,201),stamp(0));
 assert.equal(count(sql,'sace_evidence_receipts')-before,1);
 assert.equal(sql.prepare("SELECT level_cm FROM sace_station_published WHERE observed_at='2026-11-19T16:00:00-03:00'").get().level_cm,201);
});

test('correção antiga dentro da janela SACE vira revisão mesmo sem mudar a última leitura',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true,false,200));
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',true,false,201),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),3);
 assert.deepEqual(sql.prepare("SELECT revision_no,level_cm FROM sace_measurement_revisions WHERE observed_at='2026-11-19T16:00:00-03:00' ORDER BY revision_no").all().map(r=>({...r})),
   [{revision_no:1,level_cm:200},{revision_no:2,level_cm:201}]);
 assert.equal(sql.prepare("SELECT level_cm FROM sace_station_published WHERE observed_at='2026-11-19T16:00:00-03:00'").get().level_cm,201);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,250);
});

test('correção retroativa, replay e reversão preservam versões de valores',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw());
 await ingest(DB,raw('GV Cota (cm) GOES',251),stamp(0));
 assert.deepEqual(sql.prepare('SELECT revision_no,level_cm FROM sace_measurement_revisions ORDER BY revision_no').all().map(r=>({...r})),
  [{revision_no:1,level_cm:250},{revision_no:2,level_cm:251}]);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,251);
 await ingest(DB,raw('GV Cota (cm) GOES',251),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),2);
 await ingest(DB,raw('GV Cota (cm) GOES',250),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),3);
});

test('troca de sensor, sem colisão de identidade da medição',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw('GV Cota (cm) GOES',250));
 await ingest(DB,raw('GV Cota (cm) RADAR',249),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),2);
 assert.deepEqual(sql.prepare('SELECT revision_no FROM sace_measurement_revisions').all().map(r=>({...r})),
  [{revision_no:1},{revision_no:1}]);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,249);
});

test('reordenação das colunas não cria leitura falsa nem revisão extra',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw());
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00',false,true),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),1);
 assert.equal(count(sql,'sace_evidence'),2);
});

test('correção de leitura antiga preserva último dado válido',async()=>{
 const {sql,DB}=openDb();
 await ingest(DB,raw('GV Cota (cm) GOES',250,'17:00'));
 await ingest(DB,raw('GV Cota (cm) GOES',230,'16:00'),stamp(0));
 await ingest(DB,raw('GV Cota (cm) GOES',231,'16:00'),stamp(0));
 assert.equal(count(sql,'sace_measurement_revisions'),3);
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,250);
});

test('hash adulterado segue bloqueado e não cria versões',async()=>{
 const {sql,DB}=openDb();
 const {contract,rawByStation}=await packet(raw());
 contract.stations.find(r=>r.station_id===50).evidence_sha256='0'.repeat(64);
 const result=await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 assert.equal(result.stations.find(r=>r.station_id===50).reason,'EVIDENCE_SHA256_MISMATCH');
 assert.equal(count(sql,'sace_measurement_revisions'),0);
 assert.equal(count(sql,'sace_evidence'),0);
});

test('migração D1 0003 faz backfill sem alterar a tabela histórica 0002',()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./migrations/0002_sace_official.sql',import.meta.url),'utf8'));
 sql.prepare('INSERT INTO sace_station_published '+
  '(station_id,source,observed_at,level_cm,observed_at_raw,checked_at,source_url,publication_url,'+
  'evidence_sha256,source_sensor,time_basis,station_name,station_code,ingested_at) '+
  'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
 .run(50,'SGB/SACE','2026-11-19T17:00:00-03:00',250,'19/11/2026 17:00',
  stamp(-60000),SOURCE_URL,REPORT_URL,'a'.repeat(64),'GV Cota (cm) GOES',
  'SACE GeoJSON fusoHorario=GMT-3','Governador Valadares','56850000',stamp(-60000));
 sql.exec(readFileSync(new URL('./migrations/0003_sace_evolution.sql',import.meta.url),'utf8'));
 assert.equal(count(sql,'sace_station_published'),1);
 assert.equal(count(sql,'sace_measurement_revisions'),1);
 assert.equal(count(sql,'sace_evidence_receipts'),1);
 assert.equal(sql.prepare('SELECT revision_no,level_cm FROM sace_measurement_revisions').get().revision_no,1);
});
