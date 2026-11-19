'use strict';
const C = require('../public/dashboard-core.js');
const NOW = Date.parse('2026-11-18T23:31:00Z');
const iso = (minutes) => new Date(NOW-minutes*60000).toISOString();
const reading = (m, quality='validated') => ({
 station_code:C.STATION, observed_at_utc:iso(m), fetched_at_utc:iso(m-1),
 level_cm:275, quality, source:'FIXTURE SINTETICA INDEPENDENTE', source_quality_status:0
});
const base = () => ({
 schema:C.SCHEMA,contract:C.CONTRACT,generated_at:iso(0),
 station:{code:C.STATION,name:'GV',river:'Rio Doce'},
 source:{name:'FIXTURE',official_url:'https://example.org/fixture'},
 mode:'operational',stale:false,publication_allowed:true,staging:null,
 health:{stale:false,last_success_at_utc:iso(1)},
 current:reading(10),history:[reading(40),reading(10)],
 historical_reference:reading(120,'historical_verified'),
 thresholds:null,forecast:{status:'not_validated',probabilities:null}
});
const cases=[
 ['controle-positivo',()=>{}],
 ['F01-health-publication_status-BLOCKED',s=>s.health.publication_status='BLOCKED'],
 ['F01-health-quality_status-UNKNOWN',s=>s.health.quality_status='UNKNOWN'],
 ['F01-snapshot-publication_status-REJECTED',s=>s.publication_status='REJECTED'],
 ['F01-source-publication_status-DENIED',s=>s.source.publication_status='DENIED'],
 ['F01-current-publication_status-BLOCKED',s=>s.current.publication_status='BLOCKED'],
 ['F01-current-quality_status-UNKNOWN',s=>s.current.quality_status='UNKNOWN'],
 ['F01-historico-publication_status-BLOCKED',s=>s.history[1].publication_status='BLOCKED'],
 ['F01-health-last_success-ausente',s=>delete s.health.last_success_at_utc]
];
for(const [name,mutate] of cases){
 const s=base();mutate(s);
 const r={name,gate:C.publicationGate(s),current:C.currentState(s,NOW).valid,
 history:C.safeHistory(s,'24h',NOW).length,reference:C.safeHistoricalReference(s,NOW)!==null,
 threshold:C.thresholds(s,NOW)!==null};
 console.log(JSON.stringify(r));
}
