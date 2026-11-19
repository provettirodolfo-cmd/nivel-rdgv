// Publicação SACE/SGB identificada pela origem pública. Última medição NÃO é hora da consulta.
export const OFFICIAL_SOURCE='https://sace.sgb.gov.br/doce/';
export const EMPTY_SNAPSHOT=Object.freeze({
 schema:'nivel-rdgv.publication.v1',station_code:'56850000',source:'SGB/SACE',
 source_url:OFFICIAL_SOURCE,reading:null,checked_at:null,status:'unavailable'
});
const ISO=v=>typeof v==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(v)&&Number.isFinite(Date.parse(v));
const NUMBER=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000;
export function validateOfficialSnapshot(data,now=Date.now()){
 if(!data||typeof data!=='object'||Array.isArray(data))return {valid:false,reason:'missing'};
 if(data.schema!==EMPTY_SNAPSHOT.schema||data.station_code!=='56850000'||data.source!=='SGB/SACE'||data.source_url!==OFFICIAL_SOURCE)
  return {valid:false,reason:'source_or_station'};
 const r=data.reading;
 if(data.status!=='published'||!r||!NUMBER(r.level_cm)||!ISO(r.observed_at)||!ISO(data.checked_at)||
    typeof r.evidence_sha256!=='string'||!/^[a-fA-F0-9]{64}$/.test(r.evidence_sha256)||
    typeof r.publication_url!=='string'||!r.publication_url.startsWith(OFFICIAL_SOURCE)||
    Date.parse(r.observed_at)>now+5*60000||Date.parse(data.checked_at)>now+5*60000||
    Date.parse(r.observed_at)>Date.parse(data.checked_at))
  return {valid:false,reason:'missing_or_bad_reading'};
 return {valid:true,reading:r,age_minutes:Math.max(0,Math.round((now-Date.parse(r.observed_at))/60000))};
}
export function visibleSnapshot(data,now=Date.now()){
 return validateOfficialSnapshot(data,now).valid?data:EMPTY_SNAPSHOT;
}
