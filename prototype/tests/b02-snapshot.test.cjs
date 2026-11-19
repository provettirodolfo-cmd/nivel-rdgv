'use strict';
/* Prova contrato P-B02 do commit e3fd8cef, offline, sem queries à ANA. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const C=require('../public/dashboard-core.js');
const file=path.join(__dirname,'../public/data/snapshot.v1.json');
const raw=fs.readFileSync(file);
const snapshot=JSON.parse(raw.toString('utf8'));
const copy=patch=>structuredClone({...snapshot,...patch});
const NOW=Date.parse('2026-11-18T23:31:00Z');
const iso=delta=>new Date(NOW-delta*60000).toISOString();
const reading=(age=10,level=275)=>({
  station_code:C.STATION,observed_at_utc:iso(age),
  fetched_at_utc:iso(Math.max(0,age-1)),level_cm:level,
  quality:'validated',source:'FIXTURE SINTÉTICA, NÃO MEDIÇÃO REAL'
});
function accepted(overrides={}){
 // Fixture operacional deve ter geracao posterior a ultima coleta, sem reutilizar
 // generated_at do arquivo P-B02 em HOLD (23:27:34Z) com coleta sintetica 23:30Z.
 return copy({generated_at:iso(0),mode:'operational',stale:false,publication_allowed:true,staging:null,
  source:{name:'FIXTURE SINTÉTICA',official_url:'https://sace.sgb.gov.br/doce/'},
  current:reading(),history:[reading(40,270),reading(10,275)],
  health:{collector:'TEST_FIXTURE',stale:false,last_success_at_utc:iso(1)},...overrides});
}
test('snapshot versionado tem o mesmo SHA256 do P-B02 e3fd8cef',()=>{
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex').toUpperCase(),
   '98D2BA6588470058D29503D8EA352A5C355EE4CA8588E6D1531DD8A2C251F5E7');
});
test('aceita o payload real P-B02 sem relaxar contrato',()=>{
 assert.equal(C.validateSnapshot(snapshot),snapshot);
 assert.equal(snapshot.schema,C.SCHEMA);assert.equal(snapshot.contract,C.CONTRACT);
 assert.equal(snapshot.station.code,'56850000');
});
test('HOLD P-B02: todos os campos operacionais sem leitura',()=>{
 assert.equal(snapshot.current,null);
 assert.deepEqual(snapshot.history,[]);
 assert.equal(snapshot.historical_reference,null);
 assert.equal(snapshot.stale,true);
 assert.equal(snapshot.health.stale,true);
 assert.equal(snapshot.publication_allowed,false);
 assert.equal(snapshot.forecast.status,'not_validated');
 assert.equal(snapshot.forecast.probabilities,null);
});
test('generated_at identifica geração de arquivo, não horário do sensor',()=>{
 assert.equal(snapshot.generated_at,'2026-11-18T23:27:34Z');
 assert.equal(snapshot.staging.observed_at_utc,null);
 assert.equal(snapshot.staging.last_fetched_at_utc,null);
 assert.equal(snapshot.health.last_success_at_utc,null);
});
test('HOLD real bloqueia nível, histórico e limiar',()=>{
 assert.equal(C.currentState(snapshot,NOW).valid,false);
 assert.deepEqual(C.safeHistory(snapshot,'24h',NOW),[]);
 assert.equal(C.thresholds(snapshot,NOW),null);
});
test('HOLD não publica mesmo que apareça valor validado em current',()=>{
 const malicious=copy({current:reading(),history:[reading(20,270),reading(10,275)]});
 assert.equal(C.currentState(malicious,NOW).valid,false);
 assert.deepEqual(C.safeHistory(malicious,'48h',NOW),[]);
});
test('HOLD bloqueia mesmo com publication_allowed=true isolado',()=>{
 const p=copy({current:reading(),history:[reading(10,275),reading(20,270)],
   publication_allowed:true,stale:true});
 assert.equal(C.currentState(p,NOW).valid,false);
 assert.deepEqual(C.safeHistory(p,'24h',NOW),[]);
});
test('health stale isolado impede leitura atual',()=>{
 assert.equal(C.currentState(accepted({health:{stale:true,last_success_at_utc:iso(1)}}),NOW).valid,false);
});
test('coleta sem last_success_at_utc impede nível atual',()=>{
 assert.equal(C.currentState(accepted({health:{stale:false,last_success_at_utc:null}}),NOW).valid,false);
});
test('qualidade de staging não é liberada por erro nos demais gates',()=>{
 const p=accepted({staging:{quality_flags:['PUBLICATION_HOLD']}});
 assert.equal(C.currentState(p,NOW).valid,false);
});
test('gate completo de fixture só habilita dois horários verificados',()=>{
 const p=accepted();
 assert.equal(C.currentState(p,NOW).valid,true);
 assert.equal(C.safeHistory(p,'24h',NOW).length,2);
 assert.equal(C.segments(C.safeHistory(p,'24h',NOW)).length,1);
});
test('um ponto não produz curva',()=>{
 const p=accepted({history:[reading()]});
 assert.equal(C.safeHistory(p,'24h',NOW).length,1);
 assert.deepEqual(C.segments(C.safeHistory(p,'24h',NOW)),[]);
});
test('dois pontos com mesmo horário se reduzem a um',()=>{
 const p=accepted({history:[reading(10,275),reading(10,275)]});
 assert.equal(C.safeHistory(p,'24h',NOW).length,1);
});
test('geração de snapshot não é substituída por timestamp medido',()=>{
 const p=accepted({generated_at:iso(200)});
 assert.equal(C.validateSnapshot(p).generated_at,iso(200));
 assert.equal(p.current.observed_at_utc,iso(10));
});
test('contrato diferente P-A01 e estação divergente são rejeitados',()=>{
 for(const p of [copy({contract:'P-A01.G1.v1'}),copy({station:{code:'56825000'}})]){
  assert.throws(()=>C.validateSnapshot(p));
 }
});
test('tipos de stale/publication_allowed devem ser boolean',()=>{
 for(const p of [copy({stale:'true'}),copy({publication_allowed:'false'}),
                 copy({health:{stale:'true'}})])assert.throws(()=>C.validateSnapshot(p));
});
test('referência ausente não pode ser fabricada',()=>{
 assert.throws(()=>C.validateSnapshot(copy({historical_reference:undefined})));
});
test('historical_reference não aceita número isolado',()=>{
 assert.throws(()=>C.validateSnapshot(copy({historical_reference:270})));
});
test('schema incompatível e histórico não array falham antes de renderizar',()=>{
 for(const p of [copy({schema:'monitor-rio-doce.snapshot.v2'}),copy({history:{}})])
  assert.throws(()=>C.validateSnapshot(p));
});
test('fonte e campo de forecast inválidos falham com segurança',()=>{
 for(const p of [copy({source:null}),copy({forecast:{}})])
  assert.throws(()=>C.validateSnapshot(p));
});
test('staging nunca vira observação visual por sua mera presença',()=>{
 const p=copy({staging:{record_count:166,level_cm:null,quality_flags:['PUBLICATION_HOLD']}});
 assert.equal(C.currentState(p,NOW).valid,false);
 assert.deepEqual(C.safeHistory(p,'30d',NOW),[]);
});
