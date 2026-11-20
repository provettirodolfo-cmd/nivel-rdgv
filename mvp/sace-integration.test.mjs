import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {STATIONS} from './stations.mjs';
import {parseDwrHtml as manualDwr,parseReport as manualReport,decideReading as manualDecide} from './sace-official-collector.mjs';
import {parseDwrHtml,parseReport,decideReading} from './sace-core.mjs';
import {ingestOfficialReadings,validateOfficialRecord,evidenceDigest} from './sace-ingest.mjs';
import {collectBackendCycle,runSaceCycle,slotAt} from './sace-cycle.mjs';
import {publicSaceStations,publicSaceSnapshot} from './sace-public.mjs';
import worker from './worker.mjs';
const DIR=process.env.SACE_EVIDENCE_DIR;
const NOW=Date.parse('2026-11-19T12:40:00Z');
function d1(){
 const db=new DatabaseSync(':memory:');
 return {
  db,
  exec(sql){db.exec(sql)},
  prepare(sql){
   const stmt=db.prepare(sql);
   const wrapper=args=>({first:async()=>stmt.get(...args)??null,
      all:async()=>({results:stmt.all(...args)}),
      run:async()=>({meta:{changes:stmt.run(...args).changes}})});
   return {...wrapper([]),bind(...args){return wrapper(args)}};
  },
  async batch(stmts){
   db.exec('BEGIN TRANSACTION');
   try{const result=[];for(const stmt of stmts)result.push(await stmt.run());db.exec('COMMIT');return result}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 };
}
async function fixtures(){
 const contract=JSON.parse(await readFile(join(DIR,'official-readings.v1.json'),'utf8'));
 const rawByStation=new Map();
 for(const s of STATIONS){
  rawByStation.set(s.id,{bytes:new Uint8Array(await readFile(join(DIR,'sace-pm-'+s.id+'.dwr.txt'))),httpStatus:200});
 }
 const geo=await readFile(join(DIR,'sace-geojson-point.json'));
 return {contract,rawByStation,geo};
}
async function migrate(db){
 db.exec(await readFile(new URL('./migrations/0001_mvp.sql',import.meta.url),'utf8'));
 db.exec(await readFile(new URL('./migrations/0002_sace_official.sql',import.meta.url),'utf8'));
 db.exec(await readFile(new URL('./migrations/0003_sace_evolution.sql',import.meta.url),'utf8'));
}
test('P-A01 replay real 8/8: mesmo parser e hash', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures();
 for(const row of contract.stations){
  assert.equal(validateOfficialRecord(row,NOW).valid,true,JSON.stringify(row));
  const raw=rawByStation.get(row.station_id).bytes;
  assert.equal(await evidenceDigest(raw),row.evidence_sha256);
  const html=parseDwrHtml(new TextDecoder().decode(raw));
  const p=parseReport(html),m=manualReport(manualDwr(new TextDecoder().decode(raw)));
  assert.deepEqual(p,m);
  assert.deepEqual(decideReading(p,'GMT-3',row.checked_at),manualDecide(m,'GMT-3',row.checked_at));
 }
});
test('contrato real → D1 → API /api/stations e /api/snapshot, 8/8', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures(),DB=d1();
 await migrate(DB);
 const output=await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 assert.equal(output.ok,true,JSON.stringify(output));
 assert.equal(output.stations.filter(s=>s.status==='published').length,8);
 const publishedCount=DB.db.prepare('SELECT count(*) n FROM sace_station_published').get().n;
 assert.ok(publishedCount>=8,'histórico completo do relatório conservado');
 assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_evidence').get().n,8);
 const {payload}=await publicSaceStations({DB},NOW);
 assert.equal(payload.stations.filter(s=>s.reading).length,8);
 for(const r of contract.stations){
  const st=payload.stations.find(x=>x.id===r.station_id);
  assert.equal(st.reading.level_cm,r.level_cm);
  assert.equal(st.reading.observed_at,r.observed_at);
  assert.equal(st.reading.observed_at_raw,r.observed_at_raw);
  assert.equal(st.last_query.status,'published');
 }
 const {snapshot}=await publicSaceSnapshot({DB},NOW);
 assert.equal(snapshot.reading.level_cm,257);
 const api=await worker.fetch(new Request('https://test.invalid/api/stations'),{DB});
 assert.equal(api.status,200);
 assert.equal((await api.json()).stations.length,8);
 // Chamada de visitante não tem credenciais nem referências ao endpoint SGB.
 const snapApi=await worker.fetch(new Request('https://test.invalid/api/snapshot'),{DB});
 assert.equal(snapApi.status,200);
 const state=await snapApi.json();assert.equal(state.reading.level_cm,257);
 const duplicated=await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 assert.equal(duplicated.ok,true);
 assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_station_published').get().n,publishedCount);
});
test('falha parcial preserva cota antiga, consulta tem estado separado', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures(),DB=d1();
 await migrate(DB);
 await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 const next=structuredClone(contract),missing=next.stations.find(s=>s.station_id===150);
 missing.status='source_error';missing.level_cm=null;missing.observed_at=null;
 missing.checked_at='2026-11-19T12:35:00Z';missing.error_code='HTTP_429';
 next.checked_at='2026-11-19T12:35:00Z';
 const result=await ingestOfficialReadings(DB,next,{rawByStation,now:NOW});
 assert.equal(result.ok,true);
 const {payload}=await publicSaceStations({DB},NOW);
 const st=payload.stations.find(s=>s.id===150);
 assert.equal(st.reading.level_cm,144);
 assert.equal(st.last_query.status,'source_error');
 assert.equal(st.last_query.error_code,'HTTP_429');
 assert.equal(payload.stations.filter(s=>s.reading).length,8);
});
test('hash adulterado, identidade divergente e horário futuro não substituem cota', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures(),DB=d1();
 await migrate(DB);await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 const changed=structuredClone(contract);
 changed.checked_at='2026-11-19T12:36:00Z';
 const a=changed.stations.find(s=>s.station_id===102);
 a.evidence_sha256='0'.repeat(64);a.checked_at='2026-11-19T12:36:00Z';
 const b=changed.stations.find(s=>s.station_id===8551);
 b.station_name='Nome falso';b.checked_at='2026-11-19T12:36:00Z';
 const c=changed.stations.find(s=>s.station_id===153);
 c.observed_at='2026-11-20T08:15:00-03:00';c.checked_at='2026-11-19T12:36:00Z';
 const o=await ingestOfficialReadings(DB,changed,{rawByStation,now:NOW});
 assert.deepEqual(o.stations.filter(s=>s.status==='invalid').map(s=>s.station_id).sort(),[102,153,8551].sort());
 const {payload}=await publicSaceStations({DB},NOW);
 assert.equal(payload.stations.find(s=>s.id===102).reading.level_cm,182);
 assert.equal(payload.stations.find(s=>s.id===8551).reading.level_cm,281);
 assert.equal(payload.stations.find(s=>s.id===153).reading.level_cm,137);
});
test('zero publicado é legítimo; sem cota jamais vira zero', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures(),DB=d1();
 await migrate(DB);await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 const next=structuredClone(contract),gv=next.stations.find(s=>s.station_id===50);
 const html='<table id="tableRelatorio"><tr><td>Data</td><td>Hora</td><td>GV Cota (cm) GOES</td></tr>'+
  '<tr><td>19/11/2026</td><td>08:20</td><td>0</td></tr></table>';
 const body='//#DWR-REPLY\n'+'dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(html)+');';
 const bytes=new TextEncoder().encode(body);
 gv.status='published';gv.level_cm=0;gv.observed_at='2026-11-19T08:20:00-03:00';
 gv.observed_at_raw='19/11/2026 08:20';gv.checked_at='2026-11-19T12:34:00Z';
 gv.source_sensor='GV Cota (cm) GOES';gv.evidence_sha256=await evidenceDigest(bytes);
 gv.evidence_ref='test:zero';next.checked_at='2026-11-19T12:34:00Z';
 rawByStation.set(50,{bytes,httpStatus:200});
 const outcome=await ingestOfficialReadings(DB,next,{rawByStation,now:NOW});
 assert.equal(outcome.stations.find(s=>s.station_id===50).status,'published');
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,0);
 const unavailable=structuredClone(next),z=unavailable.stations.find(s=>s.station_id===50);
 z.status='unavailable';z.level_cm=null;z.observed_at=null;
 z.checked_at='2026-11-19T12:38:00Z';unavailable.checked_at=z.checked_at;
 await ingestOfficialReadings(DB,unavailable,{rawByStation,now:NOW});
 assert.equal((await publicSaceSnapshot({DB},NOW)).snapshot.reading.level_cm,0);
 assert.equal((await publicSaceStations({DB},NOW)).payload.stations.find(s=>s.id===50).last_query.status,'unavailable');
});
test('backend: um GET cadastro + oito POST, nenhum fetch de navegador, slot de 15m preservado', {skip:!DIR},async()=>{
 const {rawByStation,geo}=await fixtures(),DB=d1();await migrate(DB);
 let calls=0,posts=0;
 const fetchImpl=async (url,init)=>{
  calls++;
  if(init.method==='GET'){assert.equal(url,'https://sace.sgb.gov.br/doce/api/geojson/point');return new Response(geo,{status:200})}
  posts++;
  const params=new URLSearchParams(init.body),id=Number(params.get('c0-param2').slice('number:'.length));
  return new Response(rawByStation.get(id).bytes,{status:200});
 };
 const clock=()=>Date.parse('2026-11-19T12:18:00Z');
 assert.equal(slotAt(clock()),'2026-11-19T12:15:00.000Z');
 assert.equal(slotAt(Date.parse('2026-11-19T12:14:59Z')),'2026-11-19T12:00:00.000Z');
 assert.equal(slotAt(Date.parse('2026-11-19T12:20:00Z')),'2026-11-19T12:15:00.000Z');
 const result=await runSaceCycle({DB,COLLECTION_ENABLED:'true'},{clock,fetchImpl,pauseMs:0});
 assert.equal(result.status,'FINISHED',JSON.stringify(result));
 assert.equal(result.ingestion.stations.filter(s=>s.status==='published').length,8);
 assert.equal(calls,9);assert.equal(posts,8);
 const again=await runSaceCycle({DB,COLLECTION_ENABLED:'true'},{clock,fetchImpl,pauseMs:0});
 assert.equal(again.status,'ALREADY_RESERVED');assert.equal(calls,9);
 const api=await worker.fetch(new Request('https://test.invalid/api/stations'),{DB});
 assert.equal(api.status,200);assert.equal(calls,9);
});
test('HTTP 206/429, tabela truncada e sensor conflitante não promovem leitura',async()=>{
 const mk=(html,status=200)=>new Response('dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(html)+');',{status});
 const bad='<table id="tableRelatorio"><tr><td>Data</td><td>Hora</td><td>Cota (cm)</td></tr>';
 assert.throws(()=>parseDwrHtml('dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(bad)+');'),/DWR_REPORT_TABLE_INCOMPLETE/);
 const conflict='<table id="tableRelatorio"><tr><td>Data</td><td>Hora</td><td>Cota (cm) GOES</td><td>Cota (cm) manual</td></tr>'+
  '<tr><td>18/11/2026</td><td>08:00</td><td>201</td><td>202</td></tr></table>';
 const parsed=parseReport(parseDwrHtml('dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(conflict)+');'));
 assert.equal(decideReading(parsed,'GMT-3','2026-11-19T12:00:00Z').status,'invalid');
 assert.equal(mk(conflict,206).status,206);
 assert.equal(mk(conflict,429).status,429);
});
test('HOLD: collection, cron, inscrições e boletins não são habilitados',async()=>{
 const res=await runSaceCycle({COLLECTION_ENABLED:'false',DB:d1()});
 assert.equal(res.status,'HOLD');
 const opts=await readFile(new URL('./wrangler.jsonc',import.meta.url),'utf8');
 assert.match(opts,/"crons": \[\]/);
 assert.match(opts,/"COLLECTION_ENABLED": "false"/);
 assert.match(opts,/"DELIVERY_ENABLED": "false"/);
});

test('runtime: 206 e 429 bloqueiam promoção, com contenção de chamadas', {skip:!DIR},async()=>{
 const {geo,rawByStation}=await fixtures();
 let posts=0;
 const fetchImpl=async (url,init)=>{
  if(init.method==='GET')return new Response(geo,{status:200});
  const id=Number(new URLSearchParams(init.body).get('c0-param2').slice(7));posts++;
  return new Response(rawByStation.get(id).bytes,{status:posts===1?206:429});
 };
 const {contract}=await collectBackendCycle({fetchImpl,clock:()=>NOW,pauseMs:0});
 assert.equal(posts,2);
 assert.equal(contract.stations[0].status,'source_error');
 assert.equal(contract.stations[0].error_code,'HTTP_206');
 assert.equal(contract.stations[1].error_code,'HTTP_429');
 assert.equal(contract.stations[2].error_code,'RATE_LIMITED');
 assert.equal(contract.stations.filter(s=>s.status==='published').length,0);
});
test('runtime: falha individual não impede atualização das demais estações', {skip:!DIR},async()=>{
 const {geo,rawByStation}=await fixtures();
 const fetchImpl=async (url,init)=>{
  if(init.method==='GET')return new Response(geo,{status:200});
  const id=Number(new URLSearchParams(init.body).get('c0-param2').slice(7));
  if(id===102)throw Error('SIMULATED_TIMEOUT');
  return new Response(rawByStation.get(id).bytes,{status:200});
 };
 const {contract}=await collectBackendCycle({fetchImpl,clock:()=>NOW,pauseMs:0});
 assert.equal(contract.stations.find(s=>s.station_id===102).status,'source_error');
 assert.equal(contract.stations.filter(s=>s.status==='published').length,7);
});
test('DOM da página de metrô: oito paradas, cotas oficiais, idade, falhas, sem fetch SGB', {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixtures(),DB=d1();await migrate(DB);
 await ingestOfficialReadings(DB,contract,{rawByStation,now:NOW});
 const payload=(await publicSaceStations({DB},NOW)).payload;
 const {runInNewContext}=await import('node:vm');
 const stations=new Map(STATIONS.map(s=>[s.id,{
   children:[],replaceChildren(){this.children=[]},append(e){this.children.push(e)}
 }]));
 const elements=new Map([['update-status',{textContent:''}],['refresh',{addEventListener(){}}]]);
 const document={
  querySelector(s){return stations.get(Number(s.match(/\d+/)?.[0]))??null},
  createElement(tag){return {tag,textContent:'',className:'',title:'',classList:{add(){}}}},
  getElementById(id){return elements.get(id)}
 };
 let calls=[],period=0;
 const fakeFetch=async url=>{calls.push(url);return new Response(JSON.stringify(payload),{status:200})};
 const original=await readFile(new URL('./site/estacoes.js',import.meta.url),'utf8');
 runInNewContext(original,{document,fetch:fakeFetch,setInterval:(_,ms)=>{period=ms},Date,Intl,Number,String,Set,Map,Math,Error});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(period,900000); // O estacoes.js legado preserva polling 15m; P0 tem polling proprio de 5m.
 assert.deepEqual(calls,['/api/stations']);
 for(const st of STATIONS){
  const texts=stations.get(st.id).children.map(x=>x.textContent).join(' | ');
  const expected=contract.stations.find(r=>r.station_id===st.id);
  assert.match(texts,new RegExp(expected.level_cm+' cm'));
  assert.match(texts,/há \d+/);
  assert.match(texts,/Consulta: publicada/);
  assert.match(texts,/SGB\/SACE/);
 }
});
test('F01.2: snapshot temporal ou contraditório não é publicável',async()=>{
 const {visibleSnapshot,validateOfficialSnapshot}=await import('./published-reading.mjs');
 const candidate={
  schema:'nivel-rdgv.publication.v1',station_code:'56850000',source:'SGB/SACE',
  source_url:'https://sace.sgb.gov.br/doce/',status:'published',checked_at:'2026-11-19T12:20:00Z',
  reading:{level_cm:257,observed_at:'2026-11-19T08:15:00-03:00',
   evidence_sha256:'a'.repeat(64),publication_url:'https://sace.sgb.gov.br/doce/'}
 };
 assert.equal(validateOfficialSnapshot(candidate,NOW).valid,true);
 assert.equal(validateOfficialSnapshot({...candidate,checked_at:'2040-01-01T00:00:00Z'},NOW).valid,false);
 assert.equal(validateOfficialSnapshot({...candidate,status:'invalid'},NOW).valid,false);
 assert.equal(validateOfficialSnapshot({...candidate,reading:{...candidate.reading,level_cm:2001}},NOW).valid,false);
 assert.equal(visibleSnapshot({...candidate,status:'source_error'},NOW).reading,null);
});
