'use strict';
/* REV05 F01.2. Somente fixtures sinteticas, sem consultas externas. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const NOW=Date.parse('2026-11-18T23:31:00Z');
const iso=m=>new Date(NOW-m*60000).toISOString();
const row=(age=10,quality='validated')=>({
 station_code:C.STATION,observed_at_utc:iso(age),fetched_at_utc:iso(age-1),
 level_cm:275,quality,source:'FIXTURE SINTETICA REV05',source_quality_status:0
});
const base=()=>({
 schema:C.SCHEMA,contract:C.CONTRACT,generated_at:iso(0),
 station:{code:C.STATION,name:'GV',river:'Rio Doce'},
 source:{name:'FIXTURE LOCAL',official_url:'https://example.org/fixture'},
 mode:'operational',stale:false,publication_allowed:true,staging:null,
 health:{stale:false,last_success_at_utc:iso(1)},
 current:row(),history:[row(40),row(10)],
 historical_reference:row(120,'historical_verified'),
 thresholds:null,forecast:{status:'experimental',probabilities:null}
});
const windows=Object.keys(C.WINDOWS);
function blocked(s,label){
 assert.equal(C.displayGate(s,NOW),false,label+' gate temporal');
 assert.equal(C.currentState(s,NOW).valid,false,label+' nivel');
 for(const w of windows)assert.deepEqual(C.safeHistory(s,w,NOW),[],label+' '+w);
 assert.equal(C.safeHistoricalReference(s,NOW),null,label+' referencia');
 assert.equal(C.thresholds(s,NOW),null,label+' limiares');
}
test('REV05 controle positivo fresco e autorizado preservado',()=>{
 const s=base();
 assert.equal(C.publicationGate(s),true);
 assert.equal(C.displayGate(s,NOW),true);
 assert.equal(C.currentState(s,NOW).valid,true);
 for(const w of windows)assert.equal(C.safeHistory(s,w,NOW).length,2);
 assert.equal(C.safeHistoricalReference(s,NOW).level_cm,275);
 assert.equal(C.thresholds(s,NOW),null,'F02 sem SHA aprovado');
});
for(const [label,mutate] of [
 ['snapshot vencido 120m com coleta 121m',s=>{
   s.generated_at=iso(120);s.health.last_success_at_utc=iso(121);
   s.current=row(130);s.history=[row(155),row(130)];
   s.historical_reference=row(160,'historical_verified');
 }],
 ['snapshot vencido 61m',s=>{s.generated_at=iso(61);s.health.last_success_at_utc=iso(62);}],
 ['coleta vencida 61m com snapshot fresco 50m',s=>{
   s.generated_at=iso(50);s.health.last_success_at_utc=iso(61);
 }],
 ['ultimo sucesso ausente',s=>delete s.health.last_success_at_utc],
 ['ultimo sucesso nulo',s=>s.health.last_success_at_utc=null],
 ['ultimo sucesso invalido',s=>s.health.last_success_at_utc='not-a-date'],
 ['ultimo sucesso sem fuso',s=>s.health.last_success_at_utc='2026-11-18 23:30:00'],
 ['ultimo sucesso depois da geracao',s=>s.health.last_success_at_utc=iso(-1)],
 ['leitura corrente posterior ao ultimo sucesso',s=>s.current.fetched_at_utc=iso(0.5)],
 ['leitura historica posterior ao ultimo sucesso',s=>s.history[1].fetched_at_utc=iso(0.5)],
 ['referencia posterior ao ultimo sucesso',s=>s.historical_reference.fetched_at_utc=iso(0.5)],
 ['geracao futura alem da tolerancia',s=>{s.generated_at=iso(-6);s.health.last_success_at_utc=iso(-5);}],
 ['coleta futura alem da tolerancia',s=>{s.generated_at=iso(-6);s.health.last_success_at_utc=iso(-5);}],
 ['qualidade contraditoria',s=>s.health.quality_status='UNKNOWN'],
 ['publicacao contraditoria',s=>s.forecast.publication_status='BLOCKED'],
 ['sinalizacao de HOLD',s=>s.health.hold=true]
]){
 test('REV05 fail-closed: '+label,()=>{
  const s=base();mutate(s);blocked(s,label);
 });
}
for (const [label,mutate] of [
 ['leitura corrente no futuro',s=>{
  s.current.observed_at_utc=iso(-6);s.current.fetched_at_utc=iso(-5);
 }],
 ['medicao corrente com horario reverso',s=>{
  s.current.observed_at_utc=iso(2);s.current.fetched_at_utc=iso(3);
 }],
 ['leitura corrente sem fetched',s=>delete s.current.fetched_at_utc],
 ['leitura corrente com fetched invalido',s=>s.current.fetched_at_utc='invalid']
]){
 test('REV05 previsao nao depende apenas do gate contratual: '+label,()=>{
  const s=base();mutate(s);
  assert.equal(C.currentState(s,NOW).valid,false);
  assert.equal(C.displayGate(s,NOW)&&C.currentState(s,NOW).valid,false);
 });
}
test('REV05 agora exige nowMs finito para todas superficies',()=>{
 const s=base();
 for(const now of [undefined,null,NaN,Infinity]){
  assert.equal(C.displayGate(s,now),false);
  assert.equal(C.currentState(s,now).valid,false);
  for(const w of windows)assert.deepEqual(C.safeHistory(s,w,now),[]);
  assert.equal(C.safeHistoricalReference(s,now),null);
  assert.equal(C.thresholds(s,now),null);
 }
});
test('REV05 snapshot P-B02 mantido bit a bit',()=>{
 const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
 const p=path.join(__dirname,'../public/data/snapshot.v1.json');
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase(),
  '98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7');
 const s=JSON.parse(fs.readFileSync(p));
 assert.equal(C.displayGate(s,NOW),false);
});
