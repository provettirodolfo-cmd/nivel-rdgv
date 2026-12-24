import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {STATIONS,SOURCE_URL} from './stations.mjs';
import {REPORT_URL,CONTRACT} from './sace-core.mjs';
import {ingestOfficialReadings} from './sace-ingest.mjs';
import {runSaceCycle} from './sace-cycle.mjs';
import worker,{publicStations,publicSnapshot} from './worker.mjs';

const NOW=Date.parse('2026-11-19T12:40:00Z');
async function d1(){
 const db=new DatabaseSync(':memory:');
 for(const file of ['0001_mvp.sql','0002_sace_official.sql','0003_sace_evolution.sql'])
  db.exec(await readFile(new URL('./migrations/'+file,import.meta.url),'utf8'));
 return {db,prepare(sql){
  const stmt=db.prepare(sql);
  const bound=args=>({first:async()=>stmt.get(...args)??null,
   all:async()=>({results:stmt.all(...args)}),
   run:async()=>({meta:{changes:stmt.run(...args).changes}})});
  return {...bound([]),bind(...args){return bound(args)}};
 },async batch(statements){
  db.exec('BEGIN TRANSACTION');
  try{for(const s of statements)await s.run();db.exec('COMMIT')}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
}
function seedLegacy(DB){
 const checkedAt=new Date().toISOString();
 const observedAt=new Date(Date.now()-60000).toISOString();
 const digest='a'.repeat(64);
 DB.db.prepare('INSERT INTO official_station_levels (station_id,level_cm,observed_at,checked_at,source,source_url,evidence_sha256) VALUES (?,?,?,?,?,?,?)')
  .run(150,199,observedAt,checkedAt,'SGB/SACE',SOURCE_URL,digest);
 const payload={
  schema:'nivel-rdgv.publication.v1',station_code:'56850000',source:'SGB/SACE',
  source_url:SOURCE_URL,status:'published',checked_at:checkedAt,
  reading:{level_cm:199,observed_at:observedAt,evidence_sha256:digest,publication_url:SOURCE_URL}
 };
 DB.db.prepare('INSERT INTO public_snapshots (id,payload,source_hash,captured_at) VALUES (1,?,?,?)')
  .run(JSON.stringify(payload),digest,checkedAt);
}
function watchLegacyReads(DB,failures={}){
 let reads=0;
 const prepare=DB.prepare.bind(DB);
 DB.prepare=sql=>{
  if(sql.includes('sqlite_master')&&failures.schema)
   throw Error(failures.schema);
  if(sql.includes('sace_station_published')&&failures.published)
   throw Error(failures.published);
  if(sql.includes('official_station_levels')||sql.includes('public_snapshots'))reads++;
  return prepare(sql);
 };
 return ()=>reads;
}
async function assertUnavailableEverywhere(DB,legacyReads){
 const now=Date.now();
 const stations=await publicStations({DB},now);
 const snapshot=await publicSnapshot({DB},now);
 assert.ok(stations.stations.every(s=>s.status==='unavailable'&&s.reading===null));
 assert.equal(snapshot.reading,null);
 assert.doesNotMatch(JSON.stringify({stations,snapshot}),/"level_cm":199/);
 const stationsResponse=await worker.fetch(new Request('https://rdgv.test/api/stations'),{DB});
 assert.equal(stationsResponse.status,200);
 const stationsApi=await stationsResponse.json();
 assert.ok(stationsApi.stations.every(s=>s.status==='unavailable'&&s.reading===null));
 assert.doesNotMatch(JSON.stringify(stationsApi),/"level_cm":199/);
 const snapshotResponse=await worker.fetch(new Request('https://rdgv.test/api/snapshot'),{DB});
 assert.equal(snapshotResponse.status,200);
 const snapshotApi=await snapshotResponse.json();
 assert.equal(snapshotApi.reading,null);
 assert.doesNotMatch(JSON.stringify(snapshotApi),/"level_cm":199/);
 assert.equal(legacyReads(),0);
}
async function assertLegacyAvailableEverywhere(DB,legacyReads){
 const now=Date.now();
 const stations=await publicStations({DB},now);
 assert.equal(stations.stations.find(s=>s.id===150).reading.level_cm,199);
 const snapshot=await publicSnapshot({DB},now);
 assert.equal(snapshot.reading.level_cm,199);
 const stationsResponse=await worker.fetch(new Request('https://rdgv.test/api/stations'),{DB});
 assert.equal(stationsResponse.status,200);
 const stationsApi=await stationsResponse.json();
 assert.equal(stationsApi.stations.find(s=>s.id===150).reading.level_cm,199);
 const snapshotResponse=await worker.fetch(new Request('https://rdgv.test/api/snapshot'),{DB});
 assert.equal(snapshotResponse.status,200);
 const snapshotApi=await snapshotResponse.json();
 assert.equal(snapshotApi.reading.level_cm,199);
 assert.equal(legacyReads(),4);
}
const contractAt=(at,code)=>({schema:CONTRACT,source:'SGB/SACE',checked_at:at,
 stations:STATIONS.map(st=>({
  station_id:st.id,station_name:st.name,station_code:st.code_ana??null,
  source_station_id:{geojson_feature_id:'pm-'+st.id,point_id:st.id,
   dwr_method:'RelatorioService.gerarRelatorioVerDados',
   dwr_parameters:{hours:24,point_id:st.id}},
  status:'source_error',level_cm:null,observed_at:null,observed_at_raw:null,
  source_url:SOURCE_URL,publication_url:REPORT_URL,
  evidence_sha256:null,evidence_ref:null,
  checked_at:at,error_code:code,error_detail:'falha do teste'
 }))});

test('REV02 consulta mais nova com fuso -03 substitui consulta UTC anterior',async()=>{
 const DB=await d1();
 assert.equal((await ingestOfficialReadings(DB,contractAt('2026-11-19T12:00:00Z','OLD'),
  {now:NOW})).ok,true);
 assert.equal((await ingestOfficialReadings(DB,contractAt('2026-11-19T09:05:00-03:00','NEW'),
  {now:NOW})).ok,true);
 const checks=DB.db.prepare('SELECT checked_at,error_code FROM sace_station_checks WHERE station_id=50').get();
 assert.equal(checks.error_code,'NEW');
 assert.equal(checks.checked_at,'2026-11-19T12:05:00.000Z');
});

test('REV02 slot previsto preservado, carimbo da consulta usa relógio efetivo',async()=>{
 const DB=await d1();
 const planned=Date.parse('2026-11-19T12:00:00Z');
 const clock=()=>Date.parse('2026-11-19T12:18:00Z');
 const result=await runSaceCycle({DB,COLLECTION_ENABLED:'true'},
  {clock,slotTime:planned,pauseMs:0,fetchImpl:async()=>new Response('{}',{status:503})});
 assert.equal(result.slot,'2026-11-19T12:00:00.000Z');
 assert.equal(result.status,'PARTIAL');
 const check=DB.db.prepare('SELECT checked_at FROM sace_station_checks WHERE station_id=50').get();
 assert.equal(check.checked_at,'2026-11-19T12:18:00.000Z');
});

test('REV02 erro real do novo D1 não faz API exibir fallback legado',async()=>{
 let legacyRead=0;
 const oldRecord={station_id:150,source:'SGB/SACE',source_url:SOURCE_URL,
  observed_at:'2026-11-19T11:00:00Z',checked_at:'2026-11-19T12:00:00Z',
  level_cm:199,evidence_sha256:'a'.repeat(64)};
 const DB={prepare(sql){
  if(sql.includes('sace_station_published'))throw Error('D1_IO_TIMEOUT');
  if(sql.includes('official_station_levels')){legacyRead++;return {all:async()=>({results:[oldRecord]})}};
  if(sql.includes('public_snapshots')){legacyRead++;return {first:async()=>({payload:JSON.stringify({
   schema:'nivel-rdgv.publication.v1',station_code:'56850000',source:'SGB/SACE',
   source_url:SOURCE_URL,status:'published',checked_at:'2026-11-19T12:00:00Z',
   reading:{level_cm:199,observed_at:'2026-11-19T11:00:00Z',
    evidence_sha256:'a'.repeat(64),publication_url:SOURCE_URL}
  })})}};
  throw Error('Unexpected SQL '+sql);
 }};
 const stations=await publicStations({DB},NOW);
 const snapshot=await publicSnapshot({DB},NOW);
 assert.equal(stations.stations.filter(s=>s.reading).length,0);
 assert.equal(snapshot.reading,null);
 assert.equal(legacyRead,0);
});

test('REV02 mapa bloqueia leitura quando estado da publicação contradiz cota',async()=>{
 const script=await readFile(new URL('./site/estacoes.js',import.meta.url),'utf8');
 const elements=new Map([['update-status',{textContent:''}],['refresh',{addEventListener(){}}]]);
 const cards=new Map(STATIONS.map(s=>[s.id,{children:[],replaceChildren(){this.children=[]},append(node){this.children.push(node)}}]));
 const fakeDocument={
  querySelector(s){return cards.get(Number(s.match(/\d+/)?.[0]))},
  createElement(tag){return {tag,className:'',textContent:'',classList:{add(){}}}},
  getElementById(id){return elements.get(id)}
 };
 const at=new Date(Date.now()-120000).toISOString(),checked=new Date(Date.now()-60000).toISOString();
 const payload={schema:'nivel-rdgv.stations.v1',source:'SGB/SACE',stations:STATIONS.map(s=>({
  id:s.id,status:'unavailable',last_publication_status:'unavailable',
  reading:s.id===50?{level_cm:257,observed_at:at,checked_at:checked,
   source:'SGB/SACE',evidence_sha256:'a'.repeat(64),publication_url:REPORT_URL}:null
 }))};
 runInNewContext(script,{document:fakeDocument,fetch:async()=>new Response(JSON.stringify(payload)),
  setInterval(){},Date,Intl,Number,String,Set,Map,Math,Error});
 await new Promise(r=>setImmediate(r));
 const texts=cards.get(50).children.map(c=>c.textContent).join(' | ');
 assert.match(texts,/Nível indisponível/);
 assert.doesNotMatch(texts,/257 cm/);
});

test('REV03-D fallback legado positivo quando ambas as tabelas SACE estão ausentes',async()=>{
 const DB=await d1();
 DB.db.exec('DROP TABLE sace_station_published; DROP TABLE sace_station_checks;');
 seedLegacy(DB);
 const legacyReads=watchLegacyReads(DB);
 await assertLegacyAvailableEverywhere(DB,legacyReads);
});

test('REV03-A tabela publicada presente e checks ausente bloqueiam fallback em funções e APIs',async()=>{
 const DB=await d1();
 DB.db.exec('DROP TABLE sace_station_checks;');
 seedLegacy(DB);
 const legacyReads=watchLegacyReads(DB);
 await assertUnavailableEverywhere(DB,legacyReads);
});

test('REV03-B tabela publicada ausente e checks presente bloqueiam fallback em funções e APIs',async()=>{
 const DB=await d1();
 DB.db.exec('DROP TABLE sace_station_published;');
 seedLegacy(DB);
 const legacyReads=watchLegacyReads(DB);
 await assertUnavailableEverywhere(DB,legacyReads);
});

test('REV03-C erros de leitura, marcador legado e timeout na verificação bloqueiam fallback',async()=>{
 const readFailure=await d1();
 seedLegacy(readFailure);
 const readCount=watchLegacyReads(readFailure,{published:'D1_IO_TIMEOUT'});
 await assertUnavailableEverywhere(readFailure,readCount);

 const schemaFailure=await d1();
 seedLegacy(schemaFailure);
 const schemaCount=watchLegacyReads(schemaFailure,{
  published:'D1_ERROR: no such table: sace_station_published',
  schema:'D1_IO_TIMEOUT'
 });
 await assertUnavailableEverywhere(schemaFailure,schemaCount);

 const legacyMarker=await d1();
 seedLegacy(legacyMarker);
 const markerCount=watchLegacyReads(legacyMarker,{published:'LEGACY_READING_TABLE'});
 await assertUnavailableEverywhere(legacyMarker,markerCount);
});
