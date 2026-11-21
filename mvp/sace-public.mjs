// Projeções de leitura segura do D1, sem qualquer fetch para o SGB.
import {STATIONS,stationPayload,normalizedStationReading,SOURCE_URL} from './stations.mjs';
import {EMPTY_SNAPSHOT,visibleSnapshot} from './published-reading.mjs';
import {REPORT_URL} from './sace-core.mjs';
const HEX=/^[a-f0-9]{64}$/i;
const ISO=v=>typeof v==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
function allowedRow(r,now){
 const st=STATIONS.find(s=>s.id===r.station_id);
 if(!st||r.station_name!==st.name||r.station_code!==(st.code_ana??null)||
  r.publication_url!==REPORT_URL||r.time_basis!=='SACE GeoJSON fusoHorario=GMT-3'||
  !/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(r.observed_at_raw??'')||
  typeof r.source_sensor!=='string'||!r.source_sensor.includes('Cota (cm)'))return null;
 const safe=normalizedStationReading(r,r.station_id,now);
 if(!safe||!HEX.test(r.evidence_sha256))return null;
 return {...r,observed_at_raw:r.observed_at_raw,age_minutes:safe.age_minutes};
}
export async function publicSaceStations(env,now=Date.now()){
 if(!env?.DB)return {configured:false,payload:stationPayload([],now)};
 const readings=await env.DB.prepare(
  'SELECT * FROM sace_station_published p WHERE p.observed_at=(SELECT MAX(q.observed_at) FROM sace_station_published q WHERE q.station_id=p.station_id AND q.source=p.source)').all();
 if((readings.results??[]).some(r=>r.station_id&&!r.station_name))throw Error('LEGACY_READING_TABLE');
 const checks=await env.DB.prepare('SELECT * FROM sace_station_checks').all();
 const rows=(readings.results??[]).map(r=>allowedRow(r,now)).filter(Boolean);
 const payload=stationPayload(rows,now);
 for(const item of payload.stations){
  const original=rows.find(r=>r.station_id===item.id&&r.observed_at===item.reading?.observed_at);
  if(original&&item.reading){
   item.reading={
    ...item.reading,observed_at_raw:original.observed_at_raw,
    publication_url:original.publication_url,source_sensor:original.source_sensor,
    time_basis:original.time_basis,evidence_sha256:original.evidence_sha256,
    source:'SGB/SACE'
   };
  }
  const check=(checks.results??[]).find(c=>c.station_id===item.id);
  item.last_query=check&&ISO(check.checked_at)&&Date.parse(check.checked_at)<=now+300000 ?
   {status:check.status,checked_at:check.checked_at,error_code:check.error_code??null,
    error_detail:check.error_detail??null}:
   {status:check?'invalid':'unavailable',checked_at:null,
    error_code:check?'INVALID_QUERY_CLOCK':null};
  item.last_publication_status=item.reading?'published':'unavailable';
 }
 return {configured:true,payload};
}

/**
 * Histórico somente de publicações oficiais válidas, sem preencher lacunas.
 * A janela é calculada pelo horário da medição, não da última consulta.
 */
export async function publicSaceHistory(env,hours=24,now=Date.now()){
 if(![24,48,168,720].includes(hours))throw RangeError('Janela não permitida');
 const base={schema:'nivel-rdgv.history.v1',station_code:'56850000',
   source:'SGB/SACE',source_url:SOURCE_URL,window_hours:hours,points:[]};
 if(!env?.DB)return base;
 const data=await env.DB.prepare(
  "SELECT * FROM sace_station_published WHERE station_id=50 AND source='SGB/SACE' ORDER BY observed_at DESC LIMIT 3000"
 ).all();
 const start=now-hours*60*60*1000;
 const points=(data.results??[]).filter(row=>{
  const valid=allowedRow(row,now);
  return valid&&Date.parse(row.observed_at)>=start&&Date.parse(row.observed_at)<=now+5*60000;
 }).map(row=>({observed_at:row.observed_at,level_cm:row.level_cm,
   checked_at:row.checked_at,evidence_sha256:row.evidence_sha256}))
 .sort((a,b)=>Date.parse(a.observed_at)-Date.parse(b.observed_at));
 return {...base,points};
}

export async function publicSaceSnapshot(env,now=Date.now()){
 const {configured,payload}=await publicSaceStations(env,now);
 const gv=payload.stations.find(s=>s.id===50);
 if(!gv?.reading)return {configured,snapshot:EMPTY_SNAPSHOT};
 const r=gv.reading,reading={
  level_cm:r.level_cm,observed_at:r.observed_at,evidence_sha256:r.evidence_sha256,
  publication_url:r.publication_url,observed_at_raw:r.observed_at_raw,
  source_sensor:r.source_sensor,time_basis:r.time_basis
 };
 const candidate={
  schema:'nivel-rdgv.publication.v1',station_code:'56850000',source:'SGB/SACE',
  source_url:SOURCE_URL,status:'published',
  // Query time advances on each successful poll without rewriting unchanged history.
  checked_at:gv.last_query?.checked_at&&
    Date.parse(gv.last_query.checked_at)>=Date.parse(r.checked_at)?gv.last_query.checked_at:r.checked_at,
  reading,last_query:gv.last_query
 };
 return {configured,snapshot:visibleSnapshot(candidate,now)};
}
