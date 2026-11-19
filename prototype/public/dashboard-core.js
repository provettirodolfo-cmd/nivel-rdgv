/* P-C01. Snapshot v1 versionado de P-B02: fail closed, sem consulta à ANA no browser. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.RDGVCore=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const SCHEMA='monitor-rio-doce.snapshot.v1';
 const CONTRACT='P-A01.G1.v2';
 const STATION='56850000';
 const WINDOWS=Object.freeze({'24h':24,'48h':48,'7d':168,'30d':720});
 const MAX_AGE_MS=60*60*1000;
 const MAX_GAP_MS=2*60*60*1000;
 const validISO=v=>typeof v==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(v)&&
   Number.isFinite(Date.parse(v));
 const validLevel=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000;
 const nonempty=v=>typeof v==='string'&&v.trim().length>0;
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 // Vocabulario positivo explicitamente contratado por P-A01.G1.v2.
 const ALLOWED_QUALITY=Object.freeze(['validated','VALIDATED','verified','historical_verified']);
 const qualityOK=q=>ALLOWED_QUALITY.includes(q);
 const stationOK=p=>String(p?.station_code??p?.station_code_ana??'')===STATION;
 const sourceOK=p=>nonempty(p?.source)&&!/UNVERIFIED|UNKNOWN|STAGING/i.test(p.source);
 // P-A01.G1.v2 so autoriza publicacao com publication_allowed=true e
 // mode=operational; nao homologa enumeracoes publication_status/last_event.
 // Ate existir contrato de estados positivos, qualquer valor destes e HOLD.
 const ALLOWED_PUBLICATION_STATUSES=Object.freeze([]);
 const ALLOWED_LAST_EVENTS=Object.freeze([]);
 // A autorizacao de TODAS as superficies depende de portadores sem contradicao.
 const carrierSafe=p=>p==null||(record(p)&&
   ['quality_flags','publication_flags','flags'].every(k=>!(k in p)||
     (Array.isArray(p[k])&&p[k].length===0))&&
   ['hold','publication_hold','blocked'].every(k=>!(k in p)||p[k]===false)&&
   (!('quality' in p)||qualityOK(p.quality))&&
   (!('quality_status' in p)||qualityOK(p.quality_status))&&
   (!('publication_status' in p)||ALLOWED_PUBLICATION_STATUSES.includes(p.publication_status))&&
   (!('last_event' in p)||ALLOWED_LAST_EVENTS.includes(p.last_event)));
 // Os tres relogios sao distintos: generated_at, fetched_at_utc e observed_at_utc.
 // O ultimo sucesso de coleta nunca e inferido do momento de geracao.
 const CLOCK_SKEW_MS=5*60000;
 const clockOrderOK=data=>{
   if(!validISO(data.generated_at)||!validISO(data.health.last_success_at_utc))return false;
   const generated=Date.parse(data.generated_at),last=Date.parse(data.health.last_success_at_utc);
   if(last>generated||generated-last>MAX_AGE_MS)return false;
   // Relogios obrigatorios da leitura corrente e referencia nao podem ser reversos.
   // Linhas historicas isoladas invalidas continuam filtradas em safeHistory.
   const anchors=[data.current,data.historical_reference];
   if(!anchors.every(p=>p==null||(record(p)&&validISO(p.observed_at_utc)&&
     validISO(p.fetched_at_utc)&&
     Date.parse(p.observed_at_utc)<=Date.parse(p.fetched_at_utc))))return false;
   const rows=[data.current,data.historical_reference,...data.history].filter(record);
   return rows.every(p=>!validISO(p.fetched_at_utc)||
     Date.parse(p.fetched_at_utc)<=last);
 };
 const clockFresh=(data,nowMs)=>
   clockOrderOK(data)&&Number.isFinite(nowMs)&&
   Date.parse(data.generated_at)<=nowMs+CLOCK_SKEW_MS&&
   Date.parse(data.health.last_success_at_utc)<=nowMs+CLOCK_SKEW_MS&&
   nowMs-Date.parse(data.generated_at)<=MAX_AGE_MS&&
   nowMs-Date.parse(data.health.last_success_at_utc)<=MAX_AGE_MS;
 const readingClockOK=(p,data,nowMs)=>validISO(p.fetched_at_utc)&&
   Date.parse(p.fetched_at_utc)>=Date.parse(p.observed_at_utc)&&
   Date.parse(p.fetched_at_utc)<=Date.parse(data.health.last_success_at_utc)&&
   Date.parse(p.fetched_at_utc)<=nowMs+CLOCK_SKEW_MS;
 const publicationGate=data=>record(data)&&data.schema===SCHEMA&&data.contract===CONTRACT&&
   record(data.station)&&data.station.code===STATION&&
   record(data.source)&&nonempty(data.source.name)&&
   !/UNVERIFIED|UNKNOWN|STAGING/i.test(data.source.name)&&
   /^https:\/\//.test(data.source.official_url||'')&&
   data.publication_allowed===true&&data.mode==='operational'&&data.stale===false&&
   (data.staging===null||data.staging===undefined)&&
   record(data.health)&&data.health.stale===false&&Array.isArray(data.history)&&
   [data,data.health,data.source,data.station,data.current,data.historical_reference,
    data.thresholds,data.forecast,...data.history].every(carrierSafe)&&
   clockOrderOK(data);
 // Gate unico de exibicao: contrato positivo E validade temporal na hora da consulta.
 // publicationGate permanece contratual, sem depender do relogio, para compatibilidade.
 const displayGate=(data,nowMs)=>publicationGate(data)&&clockFresh(data,nowMs)&&
   [data.current,data.historical_reference].every(p=>p==null||
     (Date.parse(p.observed_at_utc)<=nowMs+CLOCK_SKEW_MS&&
      Date.parse(p.fetched_at_utc)<=nowMs+CLOCK_SKEW_MS));
 const readingOK=p=>record(p)&&carrierSafe(p)&&stationOK(p)&&validISO(p.observed_at_utc)&&
   validLevel(p.level_cm)&&qualityOK(p.quality)&&sourceOK(p)&&
   (!('source_quality_status' in p)||p.source_quality_status===0);
 function validateSnapshot(data){
   if(!record(data)||data.schema!==SCHEMA)throw Error('Schema incompatível: somente snapshot.v1 é aceito');
   if(data.contract!==CONTRACT||!record(data.station)||data.station.code!==STATION)
     throw Error('Contrato ou estação incompatível');
   if(!validISO(data.generated_at)||!nonempty(data.mode)||!record(data.source)||
      !nonempty(data.source.name)||!nonempty(data.source.official_url)||
      !/^https:\/\//.test(data.source.official_url))
     throw Error('Snapshot incompleto: geração, modo ou fonte inválidos');
   if(typeof data.stale!=='boolean'||typeof data.publication_allowed!=='boolean'||
      !record(data.health)||typeof data.health.stale!=='boolean'||
      !Array.isArray(data.history)||!record(data.forecast)||!nonempty(data.forecast.status))
     throw Error('Snapshot incompleto: saúde, listas ou gates inválidos');
   if(!('current' in data)||!('historical_reference' in data)||
      (data.current!==null&&!record(data.current))||
      (data.historical_reference!==null&&!record(data.historical_reference)))
     throw Error('Snapshot inválido: ausência ou formato de medição/referência');
   if(data.health.last_success_at_utc!=null&&!validISO(data.health.last_success_at_utc))
     throw Error('Snapshot inválido: relógio de coleta');
   return data;
 }
 function currentState(data,nowMs){
   const p=data.current, h=data.health||{};
   if(!displayGate(data,nowMs))return {valid:false,reason:'Publicação em HOLD ou snapshot/coleta vencidos, ausentes ou incoerentes.'};
   if(!readingOK(p)||!readingClockOK(p,data,nowMs))
     return {valid:false,reason:'Medição operacional sem qualidade, relógios ou origem homologados.'};
   const observed=Date.parse(p.observed_at_utc),fetched=Date.parse(p.fetched_at_utc),
     last=Date.parse(h.last_success_at_utc);
   if(observed>nowMs+5*60000||fetched<observed||fetched>nowMs+5*60000||
      last>nowMs+5*60000||nowMs-observed>MAX_AGE_MS||
      nowMs-fetched>MAX_AGE_MS||nowMs-last>MAX_AGE_MS)
     return {valid:false,reason:'Medição antiga ou com relógios inconsistentes. Não é nível atual.'};
   return {valid:true,reading:p};
 }
 function safeHistory(data,key,nowMs){
   if(!Object.hasOwn(WINDOWS,key))throw Error('Janela desconhecida');
   if(!displayGate(data,nowMs)||!Array.isArray(data.history))return [];
   const start=nowMs-WINDOWS[key]*3600000,grouped=new Map();
   for(const p of data.history){
     if(!readingOK(p)||!readingClockOK(p,data,nowMs))continue;
     const t=Date.parse(p.observed_at_utc);
     if(t<start||t>nowMs+5*60000)continue;
     const group=grouped.get(t)||[];
     group.push(p);grouped.set(t,group);
   }
   return Array.from(grouped.entries())
     .filter(([,group])=>group.every(p=>p.level_cm===group[0].level_cm))
     .map(([time,group])=>({...group[0],time}))
     .sort((a,b)=>a.time-b.time);
 }
 function segments(points){
   if(points.length<2)return [];
   const out=[],segment=[points[0]];
   for(let i=1;i<points.length;i++){
     if(points[i].time-points[i-1].time>MAX_GAP_MS){
       if(segment.length>=2)out.push(segment.slice());
       segment.length=0;
     }
     segment.push(points[i]);
   }
   if(segment.length>=2)out.push(segment.slice());
   return out;
 }
 // Registro local confiavel de documentos cujo conteudo e aceite foram checados
 // fora do snapshot. Vazio enquanto P-A01/G1 nao homologar nenhum limiar.
 // Nunca copiar fingerprints do proprio payload para esta lista.
 const APPROVED_THRESHOLD_SHA256=Object.freeze([]);
 function thresholds(data,nowMs){
   if(!displayGate(data,nowMs))return null;
   const t=data.thresholds;
   if(!record(t)||!carrierSafe(t)||t.verified!==true||t.validity_status!=='homologated'||
      t.station_code!==STATION||!validISO(t.valid_from)||!validISO(t.valid_until)||
      !validISO(t.verified_at)||!nonempty(t.source)||
      !record(t.evidence)||!/^https:\/\//.test(t.evidence.document_url||'')||
      !/^[a-f0-9]{64}$/i.test(t.evidence.document_sha256||'')||
      !nonempty(t.evidence.document_id)||!validISO(t.evidence.approved_at)||
      !nonempty(t.evidence.approved_by)||
      !APPROVED_THRESHOLD_SHA256.includes(t.evidence.document_sha256.toUpperCase())||
      Date.parse(t.valid_from)>nowMs||Date.parse(t.valid_until)<=nowMs||
      Date.parse(t.verified_at)>nowMs||Date.parse(t.evidence.approved_at)>nowMs||
      ![t.attention_cm,t.alert_cm,t.flood_cm].every(validLevel)||
      !(t.attention_cm<t.alert_cm&&t.alert_cm<t.flood_cm))return null;
   return t;
 }
 function safeHistoricalReference(data,nowMs){
   if(!displayGate(data,nowMs))return null;
   const p=data.historical_reference;
   if(!readingOK(p)||p.quality!=='historical_verified'||
      !readingClockOK(p,data,nowMs))return null;
   const observed=Date.parse(p.observed_at_utc),fetched=Date.parse(p.fetched_at_utc);
   if(observed>nowMs+5*60000||fetched<observed||fetched>nowMs+5*60000)return null;
   return p;
 }
 return {SCHEMA,CONTRACT,STATION,WINDOWS,MAX_AGE_MS,MAX_GAP_MS,validISO,
   validateSnapshot,publicationGate,displayGate,currentState,safeHistory,segments,thresholds,safeHistoricalReference};
});
