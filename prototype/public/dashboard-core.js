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
 const qualityOK=q=>['validated','VALIDATED','verified','historical_verified'].includes(q);
 const stationOK=p=>String(p?.station_code??p?.station_code_ana??'')===STATION;
 const sourceOK=p=>nonempty(p?.source);
 const readingOK=p=>record(p)&&stationOK(p)&&validISO(p.observed_at_utc)&&
   validLevel(p.level_cm)&&qualityOK(p.quality)&&sourceOK(p);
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
   const restricted=Array.isArray(data.staging?.quality_flags)&&data.staging.quality_flags.some(x=>
     ['PUBLICATION_HOLD','TIMEZONE_UNVERIFIED','UNIT_UNVERIFIED','QC_NOT_EXPOSED','SOURCE_LEGACY_EOL'].includes(x));
   const gate=data.publication_allowed===true&&data.mode==='operational'&&
     data.stale===false&&h.stale===false&&!restricted;
   if(!gate)return {valid:false,reason:'Publicação operacional em HOLD. Nenhum nível atual autorizado.'};
   if(!readingOK(p)||!validISO(p?.fetched_at_utc)||!validISO(h.last_success_at_utc))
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
   if(data.publication_allowed!==true||data.stale===true||data.mode!=='operational')return [];
   const start=nowMs-WINDOWS[key]*3600000,grouped=new Map();
   for(const p of data.history){
     if(!readingOK(p))continue;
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
 function thresholds(data,nowMs){
   if(data.publication_allowed!==true||data.stale===true)return null;
   const t=data.thresholds;
   if(!t||t.verified!==true||t.validity_status!=='homologated'||
      !validISO(t.valid_from)||!validISO(t.valid_until)||!validISO(t.verified_at)||
      !nonempty(t.source)||Date.parse(t.valid_from)>nowMs||
      Date.parse(t.valid_until)<=nowMs||![t.attention_cm,t.alert_cm,t.flood_cm].every(validLevel)||
      !(t.attention_cm<t.alert_cm&&t.alert_cm<t.flood_cm))return null;
   return t;
 }
 return {SCHEMA,CONTRACT,STATION,WINDOWS,MAX_AGE_MS,MAX_GAP_MS,validISO,
   validateSnapshot,currentState,safeHistory,segments,thresholds};
});
