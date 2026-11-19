'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const NOW=Date.parse('2026-11-18T19:00:00Z');
const iso=(hoursAgo)=>new Date(NOW-hoursAgo*3600000).toISOString();
const reading=(hoursAgo,level=270,props={})=>({
  station_code:'56850000',observed_at_utc:iso(hoursAgo),fetched_at_utc:iso(Math.max(0,hoursAgo-0.1)),
  level_cm:level,source:'ANA - fixture de ensaio',quality:'validated',...props
});
const data=(props={})=>({
 schema:C.SCHEMA,contract:C.CONTRACT,generated_at:iso(0),
 source:{name:'FIXTURE',official_url:'https://sace.sgb.gov.br/doce/'},
 station:{code:'56850000',name:'GV',river:'Rio Doce'},
 mode:'operational',stale:false,publication_allowed:true,
 current:reading(0.25,275),history:[reading(2,270),reading(1,272),reading(.25,275)],
 historical_reference:null,
 health:{collector:'ok',stale:false,last_success_at_utc:iso(.1)},
 thresholds:{verified:false},forecast:{status:'not_validated'},...props
});
test('schema.v1 estrito',()=>{
 assert.equal(C.validateSnapshot(data()).schema,C.SCHEMA);
 for(const obj of [null,[],{},data({schema:'monitor-rio-doce.snapshot.v2'}),data({history:null}),
                    data({generated_at:'18/11/2026'}),data({health:null})])
    assert.throws(()=>C.validateSnapshot(obj));
});
test('leitura corrente com fuso, coleta, fonte, estação e publicação válidos',()=>{
 assert.equal(C.currentState(data(),NOW).valid,true);
});
test('staging P-B01, sem publicação, jamais nível atual',()=>{
 assert.equal(C.currentState(data({mode:'unverified_staging',publication_allowed:false,current:null}),NOW).valid,false);
});
test('ausência de medição corrente',()=>assert.equal(C.currentState(data({current:null}),NOW).valid,false));
test('frescor expirado mesmo com health.stale=false',()=>assert.equal(C.currentState(data({current:reading(2)}),NOW).valid,false));
test('idade de coleta vencida bloqueia',()=>assert.equal(C.currentState(data({current:reading(.3,270,{fetched_at_utc:iso(2)})}),NOW).valid,false));
test('sensor no futuro bloqueia',()=>assert.equal(C.currentState(data({current:reading(-1)}),NOW).valid,false));
test('medição com timestamp sem fuso bloqueia',()=>assert.equal(C.currentState(data({current:reading(.1,270,{observed_at_utc:'2026-11-18 15:00:00'})}),NOW).valid,false));
test('sem confirmação explícita de publicação bloqueia',()=>assert.equal(C.currentState(data({publication_allowed:undefined}),NOW).valid,false));
test('qualidade duvidosa ou número ausente bloqueia',()=>{
 for (const p of [reading(.1,270,{quality:'SOURCE_QC_NOT_EXPOSED'}),reading(.1,null),reading(.1,NaN)])
   assert.equal(C.currentState(data({current:p}),NOW).valid,false);
});
test('sensor de estação errada bloqueia',()=>assert.equal(C.currentState(data({current:reading(.1,275,{station_code:'56719998'})}),NOW).valid,false));
test('histórico ordena timestamps de verdade e evita valores repetidos',()=>{
 const p=C.safeHistory(data({history:[reading(1,271),reading(3,260),reading(1,271),reading(2,265)]}),'24h',NOW);
 assert.deepEqual(p.map(x=>x.level_cm),[260,265,271]);
});
test('conflito em mesmo horário exclui observação conflitante',()=>{
 const p=C.safeHistory(data({history:[reading(1,270),reading(1,274),reading(.5,276)]}),'24h',NOW);
 assert.deepEqual(p.map(x=>x.level_cm),[276]);
});
test('não publica histórico staging sem qualidade certificada',()=>{
 assert.deepEqual(C.safeHistory(data({history:[reading(1,270,{quality:'historical_reported'})]}),'24h',NOW),[]);
});
test('pontos sem timestamp adequado ou nível nulo excluídos',()=>{
 const p=C.safeHistory(data({history:[reading(1,null),reading(2,273,{observed_at_utc:'2026-11-18 14:00:00'}),reading(.5,272)]}),'24h',NOW);
 assert.equal(p.length,1);
});
test('recortes 24h/48h/7d/30d filtrados por horário de sensor',()=>{
 const s=data({history:[reading(1),reading(30),reading(100),reading(600)]});
 assert.deepEqual(['24h','48h','7d','30d'].map(w=>C.safeHistory(s,w,NOW).length),[1,2,3,4]);
});
test('menos de dois pontos não gera segmentos de curva',()=>{
 assert.deepEqual(C.segments([]),[]);
 assert.deepEqual(C.segments(C.safeHistory(data({history:[reading(1)]}),'24h',NOW)),[]);
});
test('lacuna > 2h não conecta a linha artificialmente',()=>{
 const p=C.safeHistory(data({history:[reading(5),reading(4.5),reading(1),reading(.5)]}),'24h',NOW);
 assert.deepEqual(C.segments(p).map(s=>s.length),[2,2]);
});
test('dois pontos muito separados formam apenas marcadores',()=>{
 const p=C.safeHistory(data({history:[reading(10),reading(1)]}),'24h',NOW);
 assert.equal(p.length,2);assert.equal(C.segments(p).length,0);
});
test('limiares SGB sem comprovação de vigência não são exibidos',()=>{
 const draft={verified:true,attention_cm:300,alert_cm:320,flood_cm:360,
              source:'SGB',valid_from:iso(48),valid_until:iso(-48),verified_at:iso(72)};
 assert.equal(C.thresholds(data({thresholds:draft}),NOW),null);
 // Marcadores no JSON nao substituem documento aprovado fora do snapshot.
 assert.equal(C.thresholds(data({thresholds:{...draft,validity_status:'homologated'}}),NOW),null);
 assert.equal(C.thresholds(data({thresholds:{...draft,validity_status:'homologated',valid_until:iso(0)}}),NOW),null);
});
test('limiares não ordenados e vigência futura bloqueados',()=>{
 const valid={verified:true,validity_status:'homologated',source:'SGB',verified_at:iso(72),
   valid_from:iso(10),valid_until:iso(-30),attention_cm:300,alert_cm:320,flood_cm:360};
 assert.equal(C.thresholds(data({thresholds:{...valid,alert_cm:250}}),NOW),null);
 assert.equal(C.thresholds(data({thresholds:{...valid,valid_from:iso(-1)}}),NOW),null);
});
test('recusa janela de período não contratada',()=>assert.throws(()=>C.safeHistory(data(),'72h',NOW)));
