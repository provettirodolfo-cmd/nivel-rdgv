'use strict';
/* P-C01 REV03: contraprovas F01/F02/F03 com fixtures apenas, nunca dados reais. */
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const NOW=Date.parse('2026-11-18T23:31:00Z');
const iso=minutes=>new Date(NOW-minutes*60000).toISOString();
const row=(age=10,extra={})=>({
  station_code:C.STATION,observed_at_utc:iso(age),fetched_at_utc:iso(age-1),
  level_cm:275,quality:'validated',source:'FIXTURE SINTETICA DE ENSAIO',...extra
});
const documentEvidence={
  document_url:'https://example.org/documento-ficticio',
  document_sha256:'a'.repeat(64),document_id:'FICTICIO-NAO-HOMOLOGADO',
  approved_at:iso(1440),approved_by:'FIXTURE-SEM-AUTORIDADE'
};
const limiar={
  verified:true,validity_status:'homologated',station_code:C.STATION,
  attention_cm:300,alert_cm:320,flood_cm:360,source:'SGB - FICTICIO',
  valid_from:iso(2880),valid_until:iso(-2880),verified_at:iso(1440),
  evidence:documentEvidence
};
const baseline=()=>({
  schema:C.SCHEMA,contract:C.CONTRACT,generated_at:iso(0),
  station:{code:C.STATION,name:'Governador Valadares',river:'Rio Doce'},
  source:{name:'FIXTURE SINTETICA',official_url:'https://example.org/fixture'},
  mode:'operational',stale:false,publication_allowed:true,staging:null,
  health:{stale:false,collector:'FIXTURE',last_success_at_utc:iso(1)},
  current:row(),history:[row(40),row(10)],
  historical_reference:row(1440,{quality:'historical_verified'}),
  thresholds:limiar,forecast:{status:'not_validated',probabilities:null}
});
function allVisibleGatesBlocked(obj){
  assert.equal(C.publicationGate(obj),false,'gate compartilhado');
  assert.equal(C.currentState(obj,NOW).valid,false,'nivel atual');
  for(const range of ['24h','48h','7d','30d'])
    assert.deepEqual(C.safeHistory(obj,range,NOW),[],'historico '+range);
  assert.equal(C.thresholds(obj,NOW),null,'limiares');
  assert.equal(C.safeHistoricalReference(obj,NOW),null,'referencia');
}
test('fixture valida comprova caminho positivo de nivel/historico/referencia',()=>{
  const x=baseline();
  assert.equal(C.publicationGate(x),true);
  assert.equal(C.currentState(x,NOW).valid,true);
  assert.equal(C.safeHistory(x,'24h',NOW).length,2);
  assert.equal(C.safeHistoricalReference(x,NOW).level_cm,275);
});
test('F01: health.stale isolado fecha todas as superficies',()=>{
  const x=baseline();x.health.stale=true;allVisibleGatesBlocked(x);
});
test('F01: PUBLICATION_HOLD no ultimo evento de health bloqueia',()=>{
  const x=baseline();x.health.last_event='PUBLICATION_HOLD';allVisibleGatesBlocked(x);
});
test('F01: flag de HOLD no envelope de staging bloqueia',()=>{
  const x=baseline();x.staging={quality_flags:['PUBLICATION_HOLD']};allVisibleGatesBlocked(x);
});
test('F01: staging com flags vazias nao vira autorizacao',()=>{
  const x=baseline();x.staging={quality_flags:[]};allVisibleGatesBlocked(x);
});
test('F01: flags desconhecidas fail closed',()=>{
  const x=baseline();x.health.quality_flags=['NEW_UNCLASSIFIED_FLAG'];allVisibleGatesBlocked(x);
});
test('F01: mode unverified_staging com publication_allowed=true permanece HOLD',()=>{
  const x=baseline();x.mode='unverified_staging';allVisibleGatesBlocked(x);
});
test('F01: stale global e autorizacao nao verdadeira bloqueiam',()=>{
  for(const override of [{stale:true},{publication_allowed:false},{publication_allowed:null}]){
    const x={...baseline(),...override};allVisibleGatesBlocked(x);
  }
});
test('F01: origem com nome unverified nao libera dados',()=>{
  const x=baseline();x.source.name='UNVERIFIED_STAGING';allVisibleGatesBlocked(x);
});
test('F01: qualidade global contraditoria bloqueia',()=>{
  const x=baseline();x.quality='not_verified';allVisibleGatesBlocked(x);
});
test('F01: flags impedientes em health, source, snapshot e station',()=>{
  for(const carrier of ['health','source','station']){
    const x=baseline();x[carrier].quality_flags=['PUBLICATION_HOLD'];allVisibleGatesBlocked(x);
  }
  const x=baseline();x.quality_flags=['PUBLICATION_HOLD'];allVisibleGatesBlocked(x);
});
test('F01: PUBLICATION_HOLD em qualquer leitura trava todas as superficies',()=>{
  const x=baseline();x.current.quality_flags=['PUBLICATION_HOLD'];allVisibleGatesBlocked(x);
  const y=baseline();y.history[1].quality_flags=['PUBLICATION_HOLD'];allVisibleGatesBlocked(y);
  const z=baseline();z.historical_reference.quality_flags=['PUBLICATION_HOLD'];allVisibleGatesBlocked(z);
});
test('F01: ponto com quality flag HOLD nao aparece na tabela',()=>{
  const x=baseline();x.history=[row(20,{quality_flags:['PUBLICATION_HOLD']}),row(10)];
  assert.deepEqual(C.safeHistory(x,'24h',NOW),[]);
  x.current.quality_flags=['PUBLICATION_HOLD'];
  assert.equal(C.currentState(x,NOW).valid,false);
});
test('F02: marcadores declarativos isolados nao homologam limiares',()=>{
  const x=baseline();
  assert.equal(C.thresholds(x,NOW),null);
  x.thresholds={...limiar,evidence:undefined};
  assert.equal(C.thresholds(x,NOW),null);
});
test('F02: alegacao de SHA e URL do proprio payload nao entra no registro confiavel',()=>{
  const x=baseline();
  x.thresholds.evidence={...documentEvidence,document_sha256:'b'.repeat(64)};
  assert.equal(C.thresholds(x,NOW),null);
});
test('F02: vigencia expirada/futura, estacao errada, valor null e ordem incorreta',()=>{
  for(const patch of [
    {valid_until:iso(1)},{valid_from:iso(-1)},{station_code:'56859999'},
    {alert_cm:null},{flood_cm:290},{verified_at:iso(-5)},
    {evidence:{...documentEvidence,approved_at:iso(-2)}}
  ]){
    const x=baseline();x.thresholds={...limiar,...patch};
    assert.equal(C.thresholds(x,NOW),null,JSON.stringify(patch));
  }
});
test('F03: unverified_staging com referencia aparentemente valida fica bloqueado',()=>{
  const x=baseline();x.mode='unverified_staging';assert.equal(C.safeHistoricalReference(x,NOW),null);
});
test('F03: referencia sem estacao ou divergente, sem qualidade, fonte ou fuso',()=>{
  for(const patch of [
    {station_code:null},{station_code:'99999999'},{quality:null},
    {quality:'historical_reported'},{source:null},{source:'UNVERIFIED_STAGING'},
    {observed_at_utc:'2026-11-18 11:00:00'}
  ]){
    const x=baseline();x.historical_reference=row(1440,{quality:'historical_verified',...patch});
    assert.equal(C.safeHistoricalReference(x,NOW),null,JSON.stringify(patch));
  }
});
test('F03: referencia com level null, fetch null, futuro ou relógio reverso',()=>{
  for(const patch of [
    {level_cm:null},{level_cm:NaN},{fetched_at_utc:null},
    {observed_at_utc:iso(-20)},{fetched_at_utc:iso(1500)}
  ]){
    const x=baseline();x.historical_reference=row(100,{quality:'historical_verified',...patch});
    assert.equal(C.safeHistoricalReference(x,NOW),null,JSON.stringify(patch));
  }
});
test('F03: quality_flags ou source_quality_status insuficiente bloqueia referencia',()=>{
  for(const patch of [
    {quality_flags:['PUBLICATION_HOLD']},{source_quality_status:null},{source_quality_status:1}
  ]){
    const x=baseline();x.historical_reference=row(100,{quality:'historical_verified',...patch});
    assert.equal(C.safeHistoricalReference(x,NOW),null,JSON.stringify(patch));
  }
});
