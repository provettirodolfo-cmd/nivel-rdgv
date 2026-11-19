import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STATIONS,LINES,stationPayload,normalizedStationReading,SOURCE_URL} from './stations.mjs';
import worker,{publicStations} from './worker.mjs';
const NOW=Date.parse('2026-11-19T18:00:00Z');
const mk=(station_id,observed_at='2026-11-19T16:30:00Z',level_cm=273)=>({
 station_id,observed_at,level_cm,checked_at:'2026-11-19T17:30:00Z',
 source:'SGB/SACE',source_url:SOURCE_URL,evidence_sha256:'a'.repeat(64)
});
test('7 estações a montante + GV sem duplicatas',()=>{
 assert.equal(STATIONS.length,8);
 assert.equal(new Set(STATIONS.map(s=>s.id)).size,8);
 assert.deepEqual(LINES.map(l=>l.nodes.length),[3,3,1,1]);
 assert.equal(LINES.flatMap(l=>l.nodes).length,8);
});
test('sem dados reais: 8 marcadores sem inventar nível',()=>{
 const data=stationPayload([],NOW);
 assert.equal(data.stations.length,8);
 assert.ok(data.stations.every(s=>s.reading===null&&s.status==='unavailable'));
});
test('leitura oficial publicada aparece com cota em cm e horário',()=>{
 const p=stationPayload([mk(150,'2026-11-19T17:30:00Z')],NOW);
 assert.equal(p.stations.find(s=>s.id===150).reading.level_cm,273);
 assert.equal(p.stations.find(s=>s.id===150).status,'published');
});
test('leitura oficial antiga permanece visível, identificada',()=>{
 const p=stationPayload([mk(152,'2026-11-17T17:30:00Z')],NOW);
 assert.equal(p.stations.find(s=>s.id===152).status,'older_publication');
});
test('ignora estação não cadastrada e dados sem origem',()=>{
 const p=stationPayload([{...mk(150),source:'DESCONHECIDO'},mk(999)],NOW);
 assert.ok(p.stations.every(s=>s.reading===null));
});
test('rejeita medições futuras, relógios inválidos e cotas impossíveis',()=>{
 assert.equal(normalizedStationReading(mk(150,'2026-11-20T17:30:00Z'),150,NOW),null);
 assert.equal(normalizedStationReading(mk(150,'2026-11-19T17:30:00'),150,NOW),null);
 assert.equal(normalizedStationReading(mk(150,'2026-11-19T16:00:00Z',99999),150,NOW),null);
});
test('prioriza última medição publicada, mesmo com ordem de ingestão inversa',()=>{
 const p=stationPayload([mk(150,'2026-11-19T17:00:00Z',212),mk(150,'2026-11-19T16:00:00Z',211)],NOW);
 assert.equal(p.stations.find(s=>s.id===150).reading.level_cm,212);
});
test('API GET /api/stations sem banco devolve marcadores vazios',async()=>{
 const r=await worker.fetch(new Request('https://test.invalid/api/stations'),{});
 assert.equal(r.status,200);
 const data=await r.json();
 assert.equal(data.stations.length,8);
 assert.ok(data.stations.every(s=>s.reading===null));
});
test('API GET /api/stations filtra registros inválidos do D1',async()=>{
 const DB={prepare(sql){
  if(sql.includes('sqlite_master'))return {all:async()=>({results:[]})};
  if(sql.includes('sace_station_published'))throw Error('D1_ERROR: no such table: sace_station_published');
  if(sql.includes('official_station_levels'))return {all:async()=>({results:[mk(150),mk(152,'2026-11-19T17:00:00Z',160),mk(999),{...mk(151),source:'BAD'}]})};
  throw Error('Unexpected SQL '+sql);
 }};
 const data=await publicStations({DB},NOW);
 assert.equal(data.stations.filter(s=>s.reading!==null).length,2);
});
test('cadastro e envio ficam em HOLD por padrão',async()=>{
 const r=await worker.fetch(new Request('https://test.invalid/api/subscribe',{
  method:'POST',headers:{'Origin':'https://test.invalid','Content-Type':'application/json'},
  body:JSON.stringify({email:'teste@example.com'})}),{});
 assert.equal(r.status,503);
});