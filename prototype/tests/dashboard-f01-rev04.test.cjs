'use strict';
/* P-C01 REV04, F01: contraprovas independentes P-V01 adaptadas como regressao.
 * Somente fixtures locais, nenhuma consulta a ANA, nenhum dado operacional. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const NOW=Date.parse('2026-11-18T23:31:00Z');
const iso=m=>new Date(NOW-m*60000).toISOString();
const row=(age=10,quality='validated')=>({
 station_code:C.STATION,observed_at_utc:iso(age),fetched_at_utc:iso(age-1),
 level_cm:275,quality,source:'FIXTURE SINTETICA P-V01',source_quality_status:0
});
const baseline=()=>({
 schema:C.SCHEMA,contract:C.CONTRACT,generated_at:iso(0),
 station:{code:C.STATION,name:'Governador Valadares',river:'Rio Doce'},
 source:{name:'FIXTURE LOCAL',official_url:'https://example.org/fixture'},
 mode:'operational',stale:false,publication_allowed:true,staging:null,
 health:{stale:false,last_success_at_utc:iso(1)},
 current:row(),history:[row(40),row(10)],
 historical_reference:row(120,'historical_verified'),
 thresholds:null,forecast:{status:'not_validated',probabilities:null}
});
const RANGES=['24h','48h','7d','30d'];
function blocked(s,label){
 assert.equal(C.publicationGate(s),false,label+' gate');
 assert.equal(C.currentState(s,NOW).valid,false,label+' current');
 for(const k of RANGES)assert.deepEqual(C.safeHistory(s,k,NOW),[],label+' '+k);
 assert.equal(C.safeHistoricalReference(s,NOW),null,label+' reference');
 assert.equal(C.thresholds(s,NOW),null,label+' thresholds');
}
test('REV04 controle positivo contratual: sem estados nao homologados',()=>{
 const s=baseline();
 assert.equal(C.publicationGate(s),true);
 assert.equal(C.currentState(s,NOW).valid,true);
 for(const k of RANGES)assert.equal(C.safeHistory(s,k,NOW).length,2);
 assert.equal(C.safeHistoricalReference(s,NOW).level_cm,275);
});
test('REV04 quality_status positivo contratual preserva caminho feliz',()=>{
 const s=baseline();
 s.health.quality_status='validated';
 s.source.quality_status='verified';
 s.current.quality_status='VALIDATED';
 s.historical_reference.quality_status='historical_verified';
 assert.equal(C.publicationGate(s),true);
 assert.equal(C.currentState(s,NOW).valid,true);
 assert.equal(C.safeHistory(s,'24h',NOW).length,2);
});
const carriers=[
 ['snapshot',s=>s],['health',s=>s.health],['source',s=>s.source],
 ['station',s=>s.station],['current',s=>s.current],
 ['history[1]',s=>s.history[1]],['historical_reference',s=>s.historical_reference],
 ['thresholds',s=>s.thresholds={verified:false}],
 ['forecast',s=>s.forecast]
];
for(const [name,get] of carriers){
 for(const [field,value] of [
  ['publication_status','BLOCKED'],['publication_status','DENIED'],
  ['publication_status','REJECTED'],['publication_status','AUTHORIZED'],
  ['publication_status',null],['publication_status',''],
  ['quality_status','UNKNOWN'],['quality_status','REJECTED'],
  ['quality_status',null],['quality_status',''],
  ['last_event','PUBLICATION_HOLD'],['last_event','COLLECTION_SUCCESS'],
  ['last_event',null],['hold',null],['publication_hold',true],['blocked',true],
  ['quality_flags',null],['publication_flags',['UNKNOWN']],
  ['flags',['UNKNOWN']]
 ]){
  test('REV04 fail closed '+name+'.'+field+'='+JSON.stringify(value),()=>{
   const s=baseline();get(s)[field]=value;blocked(s,name+'.'+field);
  });
 }
}
for(const [label,change] of [
 ['last_success ausente',s=>delete s.health.last_success_at_utc],
 ['last_success nulo',s=>s.health.last_success_at_utc=null],
 ['last_success fuso ausente',s=>s.health.last_success_at_utc='2026-11-18 23:30:00'],
 ['last_success impossivel',s=>s.health.last_success_at_utc='2026-99-99T00:00:00Z'],
 ['last_success > generated por 1min',s=>s.health.last_success_at_utc=iso(-1)],
 ['last_success > generated por 6min',s=>s.health.last_success_at_utc=iso(-6)],
 ['last_success distante do generated',s=>s.health.last_success_at_utc=iso(61)],
 ['current fetched posterior ao last success por 30s',s=>s.current.fetched_at_utc=iso(0.5)],
 ['history fetched posterior ao last success por 30s',s=>s.history[1].fetched_at_utc=iso(0.5)],
 ['historical reference fetched posterior ao last success por 30s',s=>s.historical_reference.fetched_at_utc=iso(0.5)],
 ['current fetched posterior ao last success',s=>s.current.fetched_at_utc=iso(-6)],
 ['history fetched posterior ao last success',s=>s.history[1].fetched_at_utc=iso(-6)],
 ['historical reference fetched posterior ao last success',s=>s.historical_reference.fetched_at_utc=iso(-6)]
]){
 test('REV04 relógios: '+label,()=>{
  const s=baseline();change(s);blocked(s,label);
 });
}
for(const [label,change] of [
 ['geracao vencida',s=>{s.generated_at=iso(90);s.health.last_success_at_utc=iso(91);}],
 ['coleta vencida',s=>{s.generated_at=iso(40);s.health.last_success_at_utc=iso(40);}],
 ['geracao futura',s=>{s.generated_at=iso(-6);s.health.last_success_at_utc=iso(-1);}]
]){
 test('REV04 nenhuma superficie exibe snapshot temporalmente vencido: '+label,()=>{
  const s=baseline();change(s);
  assert.equal(C.currentState(s,NOW).valid,false);
  for(const k of RANGES)assert.deepEqual(C.safeHistory(s,k,NOW),[]);
  assert.equal(C.safeHistoricalReference(s,NOW),null);
 });
}
test('REV04 historico exige fetch valido mesmo com relogio global consistente',()=>{
 const s=baseline();delete s.history[1].fetched_at_utc;
 assert.equal(C.safeHistory(s,'24h',NOW).length,1);
 s.history[0].fetched_at_utc=iso(41); // fetch anterior ao observado
 assert.deepEqual(C.safeHistory(s,'24h',NOW),[]);
});
test('REV04 fonte P-B02 segue HOLD e hash nao pode autorizar limiares',()=>{
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const p=path.resolve(__dirname,'../public/data/snapshot.v1.json');
 const bytes=fs.readFileSync(p);
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(),
  '98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7');
 const original=JSON.parse(bytes);
 assert.equal(C.publicationGate(original),false);
 for(const k of RANGES)assert.deepEqual(C.safeHistory(original,k,NOW),[]);
 assert.equal(C.thresholds(baseline(),NOW),null);
});
