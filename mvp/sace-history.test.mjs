import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {publicSaceHistory} from './sace-public.mjs';
import worker from './worker.mjs';
const NOW=Date.parse('2026-11-19T18:00:00Z');
const REPORT='https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
function db(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('./migrations/0002_sace_official.sql',import.meta.url),'utf8'));
 return {sqlite,DB:{prepare(sql){
  const stmt=sqlite.prepare(sql);
  return {all:async()=>({results:stmt.all()}),bind(...args){
   return {all:async()=>({results:stmt.all(...args)})};
  }};
 }}};
}
function insert(sqlite,observed,level=248,sensor='GV Cota (cm) GOES'){
 const local=new Date(Date.parse(observed));
 const raw=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(local).replace(',','');
 sqlite.prepare(`INSERT INTO sace_station_published
 (station_id,source,observed_at,level_cm,observed_at_raw,checked_at,source_url,
 publication_url,evidence_sha256,source_sensor,time_basis,station_name,station_code,ingested_at)
 VALUES (50,'SGB/SACE',?,?,?,?,?,?,?,?,'SACE GeoJSON fusoHorario=GMT-3',
 'Governador Valadares','56850000',?)`).run(observed,level,raw,new Date(NOW).toISOString(),
  'https://sace.sgb.gov.br/doce/',REPORT,'a'.repeat(64),sensor,new Date(NOW).toISOString());
}
test('24h, 48h e 30d retornam apenas observações reais e ordenadas',async()=>{
 const {sqlite,DB}=db();
 insert(sqlite,'2026-11-19T14:00:00-03:00',248);
 insert(sqlite,'2026-11-17T22:00:00-03:00',257);
 insert(sqlite,'2026-11-10T10:00:00-03:00',240);
 const a=await publicSaceHistory({DB},24,NOW);
 const b=await publicSaceHistory({DB},48,NOW);
 const c=await publicSaceHistory({DB},720,NOW);
 assert.equal(a.points.length,1);assert.equal(b.points.length,2);
 assert.equal(c.points.length,3);
 assert.deepEqual(c.points.map(p=>p.level_cm),[240,257,248]);
 assert.equal(a.schema,'nivel-rdgv.history.v1');
});
test('proveniência inválida nunca vira ponto histórico',async()=>{
 const {sqlite,DB}=db();
 insert(sqlite,'2026-11-19T14:00:00-03:00',248,'Sensor arbitrário');
 assert.equal((await publicSaceHistory({DB},24,NOW)).points.length,0);
});
test('sem D1 produz histórico vazio, nunca nível inventado',async()=>{
 const payload=await publicSaceHistory({},24,NOW);
 assert.equal(payload.points.length,0);
});
test('worker rejeita janela inválida e entrega API somente leitura',async()=>{
 const bad=await worker.fetch(new Request('https://site.test/api/history?hours=99'),{});
 assert.equal(bad.status,400);
 const good=await worker.fetch(new Request('https://site.test/api/history?hours=24'),{});
 assert.equal(good.status,200);
 assert.deepEqual((await good.json()).points,[]);
 const post=await worker.fetch(new Request('https://site.test/api/history',{method:'POST'}),{});
 assert.equal(post.status,405);
});
test('falha D1 explicita indisponibilidade, sem simular histórico vazio',async()=>{
 const DB={prepare(){throw Error('D1 indisponível')}};
 const res=await worker.fetch(new Request('https://site.test/api/history'),{DB});
 assert.equal(res.status,503);
});
