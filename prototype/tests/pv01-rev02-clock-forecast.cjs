'use strict';
const assert=require('node:assert/strict');
const C=require('../public/dashboard-core.js');
const NOW=Date.now(), iso=m=>new Date(NOW-m*60000).toISOString();
const reading=(m,q='validated')=>({station_code:C.STATION,
 observed_at_utc:iso(m),fetched_at_utc:iso(m-1),
 level_cm:275,quality:q,source:'FIXTURE SINTETICA P-V01 REV02',source_quality_status:0});
const base=()=>({schema:C.SCHEMA,contract:C.CONTRACT,station:{code:C.STATION},
 source:{name:'FIXTURE SINTETICA',official_url:'https://example.org/fixture'},
 generated_at:iso(0),mode:'operational',stale:false,publication_allowed:true,staging:null,
 health:{stale:false,last_success_at_utc:iso(1)},
 current:reading(10),history:[reading(40),reading(10)],
 historical_reference:reading(120,'historical_verified'),
 thresholds:null,forecast:{status:'experimental',probabilities:null}});
const valid=base();
assert.equal(C.publicationGate(valid),true);
assert.equal(C.currentState(valid,NOW).valid,true);
assert.equal(C.safeHistory(valid,'24h',NOW).length,2);
assert.ok(C.safeHistoricalReference(valid,NOW));
const expired=base();
expired.generated_at=iso(120);
expired.health.last_success_at_utc=iso(121);
expired.current=reading(130);
expired.history=[reading(155),reading(130)];
expired.historical_reference=reading(160,'historical_verified');
const result={scenario:'expired_snapshot_consistent_clocks',now:iso(0),
 generated_at:expired.generated_at,last_success_at_utc:expired.health.last_success_at_utc,
 publication_gate:C.publicationGate(expired),
 current:C.currentState(expired,NOW).valid,
 history:C.safeHistory(expired,'24h',NOW).length,
 reference:C.safeHistoricalReference(expired,NOW)!==null,
 forecast_is_rendered_by_app_gate:C.publicationGate(expired)&&expired.forecast.status==='experimental'};
console.log(JSON.stringify(result));
assert.equal(result.publication_gate,true,'precondition: contract gate remains true');
assert.equal(result.current,false);
assert.equal(result.history,0);
assert.equal(result.reference,false);
assert.equal(result.forecast_is_rendered_by_app_gate,false,
 'F01: expired snapshot must NOT expose forecast label even when publicationGate is true');
