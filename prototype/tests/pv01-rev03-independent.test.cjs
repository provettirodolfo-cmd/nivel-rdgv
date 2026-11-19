'use strict';
/* P-V01 REV03: fixtures sintéticas independentes. Não consultar rede. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const T=Date.parse('2026-11-19T02:45:00.000Z');
const at=m=>new Date(T-m*60000).toISOString();
function reading(observed,quality='validated') {
  return {station_code:C.STATION,observed_at_utc:at(observed),
    fetched_at_utc:at(observed-1),level_cm:314,quality,
    source:'PROVA INDEPENDENTE LOCAL P-V01',source_quality_status:0};
}
function fresh(){
 return {schema:C.SCHEMA,contract:C.CONTRACT,generated_at:at(1),
  station:{code:C.STATION,name:'GV',river:'Rio Doce'},
  source:{name:'PROVA INDEPENDENTE LOCAL',official_url:'https://example.invalid/official'},
  mode:'operational',publication_allowed:true,stale:false,staging:null,
  health:{stale:false,last_success_at_utc:at(2)},
  current:reading(12),history:[reading(46),reading(15)],
  historical_reference:reading(240,'historical_verified'),
  thresholds:null,forecast:{status:'experimental',probabilities:null}};
}
const windows=['24h','48h','7d','30d'];
function blockAll(s,label){
 assert.equal(C.displayGate(s,T),false,label+': displayGate');
 assert.equal(C.currentState(s,T).valid,false,label+': current');
 assert.equal(C.safeHistoricalReference(s,T),null,label+': historical reference');
 assert.equal(C.thresholds(s,T),null,label+': threshold');
 for(const w of windows)assert.deepEqual(C.safeHistory(s,w,T),[],label+': '+w);
 assert.equal(C.displayGate(s,T)&&C.currentState(s,T).valid&&s.forecast.status==='experimental',
   false,label+': forecast exposure');
}
test('controle positivo sintético recente com quatro janelas e previsão experimental',()=>{
 const s=fresh();
 assert.equal(C.publicationGate(s),true);
 assert.equal(C.displayGate(s,T),true);
 assert.equal(C.currentState(s,T).valid,true);
 assert.equal(C.safeHistoricalReference(s,T).quality,'historical_verified');
 for(const w of windows)assert.equal(C.safeHistory(s,w,T).length,2,w);
 assert.equal(C.thresholds(s,T),null,'F02 permanece não homologado');
 assert.equal(C.displayGate(s,T)&&C.currentState(s,T).valid&&s.forecast.status==='experimental',true);
});
test('expiração no avanço do relógio de uma aba previamente válida, sem I/O',()=>{
 const s=fresh();
 assert.equal(C.displayGate(s,T),true);
 const late=T+62*60000;
 assert.equal(C.displayGate(s,late),false);
 assert.equal(C.currentState(s,late).valid,false);
 assert.equal(C.safeHistoricalReference(s,late),null);
 for(const w of windows)assert.deepEqual(C.safeHistory(s,w,late),[]);
});
const cases=[
 ['snapshot 120m, coleta 121m com coerência interna',s=>{
   s.generated_at=at(120);s.health.last_success_at_utc=at(121);
   s.current=reading(140);s.history=[reading(160),reading(150)];
   s.historical_reference=reading(300,'historical_verified');
 }],
 ['snapshot 64m, coleta 55m aparentemente válida',s=>{
   s.generated_at=at(64);s.health.last_success_at_utc=at(55);
 }],
 ['snapshot 50m, coleta 62m, leituras anteriores à coleta',s=>{
   s.generated_at=at(50);s.health.last_success_at_utc=at(62);
   s.current=reading(68);s.history=[reading(90),reading(72)];
   s.historical_reference=reading(300,'historical_verified');
 }],
 ['last_success ausente',s=>{delete s.health.last_success_at_utc}],
 ['last_success null',s=>{s.health.last_success_at_utc=null}],
 ['last_success inválido',s=>{s.health.last_success_at_utc='2026-11-19 02:00:00'}],
 ['coleta após a geração',s=>{s.health.last_success_at_utc=at(0)}],
 ['geração futura > 5m',s=>{s.generated_at=at(-9);s.health.last_success_at_utc=at(-8)}],
 ['última coleta futura > 5m',s=>{
   s.generated_at=at(-7);s.health.last_success_at_utc=at(-6)}],
 ['observed posterior ao fetched corrente',s=>{
   s.current.observed_at_utc=at(8);s.current.fetched_at_utc=at(9)}],
 ['observed posterior ao fetched referência',s=>{
   s.historical_reference.observed_at_utc=at(190);
   s.historical_reference.fetched_at_utc=at(191)}],
 ['leitura corrente posterior ao last_success',s=>{
   s.current.fetched_at_utc=at(1)}],
 ['leitura histórica posterior ao last_success',s=>{
   s.history[0].fetched_at_utc=at(1)}],
 ['leitura referência posterior ao last_success',s=>{
   s.historical_reference.fetched_at_utc=at(1)}],
 ['current fetched ausente',s=>{delete s.current.fetched_at_utc}],
 ['reference observed inválido',s=>{s.historical_reference.observed_at_utc='bad'}],
 ['health BLOCKED',s=>{s.health.publication_status='BLOCKED'}],
 ['source UNKNOWN',s=>{s.source.quality_status='UNKNOWN'}],
 ['current DENIED',s=>{s.current.publication_status='DENIED'}],
 ['history REJECTED',s=>{s.history[0].publication_status='REJECTED'}],
 ['forecast com HOLD',s=>{s.forecast.publication_hold=true}],
 ['station flags contraditórias',s=>{s.station.quality_flags=['HOLD']}],
 ['snapshot stale',s=>{s.stale=true}],
 ['quality flag forecast',s=>{s.forecast.flags=['REVIEW']}],
 ['publication_allowed false',s=>{s.publication_allowed=false}],
 ['mode staging',s=>{s.mode='staging'}]
];
for(const [label,mutate] of cases){
 test('P-V01 REV03 fail-closed: '+label,()=>{
  const s=fresh();mutate(s);blockAll(s,label);
 });
}
test('relógio de avaliação não finito nega todas as superfícies',()=>{
 const s=fresh();
 for(const now of [NaN,Infinity,undefined]){
  assert.equal(C.displayGate(s,now),false);
  assert.equal(C.currentState(s,now).valid,false);
  assert.equal(C.safeHistoricalReference(s,now),null);
  for(const w of windows)assert.deepEqual(C.safeHistory(s,w,now),[]);
 }
});
test('F02 whitelist ainda vazia e imutável',()=>{
 assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/dashboard-core.js'),'utf8'),
 /const APPROVED_THRESHOLD_SHA256=Object\.freeze\(\[\]\)/);
});
