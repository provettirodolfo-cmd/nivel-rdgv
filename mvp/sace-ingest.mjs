// MVP01-B: fronteira de confiança entre contrato P-A01 e D1 de ENSAIO.
import {STATIONS,SOURCE_URL} from './stations.mjs';
import {CONTRACT,REPORT_URL,parseDwrHtml,parseReport,decideReading} from './sace-core.mjs';
import {observationsFromReport,versionStatement} from './sace-revision.mjs';
export const MAX_LEVEL_CM=2000; // interseção dos limites originais 0..2000 e 0..10000
const BY_ID=new Map(STATIONS.map(s=>[s.id,s]));
const HEX=/^[a-f0-9]{64}$/i;
const ISO=v=>typeof v==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const READING_STATES=new Set(['published','unavailable','invalid','source_error']);
const rawDate=iso=>{
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):00-03:00$/.exec(iso);
 return m?m[3]+'/'+m[2]+'/'+m[1]+' '+m[4]+':'+m[5]:null;
};
const bytesToHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export async function evidenceDigest(bytes){
 return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
}
function error(code){return {valid:false,reason:code}}
export function validateOfficialRecord(r,now=Date.now()){
 if(!r||!Number.isInteger(r.station_id)||!BY_ID.has(r.station_id))return error('STATION_ID');
 const st=BY_ID.get(r.station_id),id=r.source_station_id;
 if(r.station_name!==st.name||r.station_code!==(st.code_ana??null)||
    id?.geojson_feature_id!=='pm-'+st.id||id?.point_id!==st.id||
    id?.dwr_method!=='RelatorioService.gerarRelatorioVerDados'||
    id?.dwr_parameters?.point_id!==st.id||id?.dwr_parameters?.hours!==24)return error('STATION_IDENTITY_MISMATCH');
 if(r.source_url!==SOURCE_URL||r.publication_url!==REPORT_URL)return error('SOURCE_MISMATCH');
 if(!READING_STATES.has(r.status))return error('INVALID_STATUS');
 if(!ISO(r.checked_at)||Date.parse(r.checked_at)>now+300000)return error('INVALID_QUERY_CLOCK');
 if(r.status!=='published'){
  if(r.level_cm!==null||r.observed_at!==null)return error('ERROR_WITH_READING');
  return {valid:true,station:st};
 }
 if(r.error_code!=null||r.error_detail!=null)return error('CONTRADICTORY_PUBLISHED_STATUS');
 if(typeof r.level_cm!=='number'||!Number.isFinite(r.level_cm)||
    r.level_cm<0||r.level_cm>MAX_LEVEL_CM)return error('LEVEL_OUT_OF_RANGE');
 if(!ISO(r.observed_at)||!r.observed_at.endsWith('-03:00')||
    Date.parse(r.observed_at)>Date.parse(r.checked_at)||
    Date.parse(r.observed_at)>now+300000)return error('INVALID_MEASUREMENT_CLOCK');
 if(typeof r.observed_at_raw!=='string'||r.observed_at_raw!==rawDate(r.observed_at)||
    r.time_basis!=='SACE GeoJSON fusoHorario=GMT-3')return error('RAW_CLOCK_OR_TIME_BASIS');
 if(!HEX.test(r.evidence_sha256)||typeof r.source_sensor!=='string'||!r.source_sensor.includes('Cota (cm)'))
  return error('PROVENANCE_MISSING');
 if(r.warnings!=null&&(!Array.isArray(r.warnings)||r.warnings.some(w=>w!=='PARTIAL_ROWS_WITHOUT_COTA')))
  return error('INVALID_WARNING');
 return {valid:true,station:st};
}
export function validateOfficialContract(contract,now=Date.now()){
 if(contract?.schema!==CONTRACT||contract?.source!=='SGB/SACE'||!ISO(contract.checked_at)||
    Date.parse(contract.checked_at)>now+300000||!Array.isArray(contract.stations)||
    contract.stations.length!==STATIONS.length||
    new Set(contract.stations.map(s=>s?.station_id)).size!==STATIONS.length||
    STATIONS.some(st=>!contract.stations.some(r=>r.station_id===st.id)))return error('CONTRACT_SCHEMA_OR_STATIONS');
 return {valid:true};
}
async function replay(r,proof){
 if(r.status!=='published')return {valid:true};
 if(!proof)return error('RAW_EVIDENCE_REQUIRED');
 const bytes=proof.bytes instanceof Uint8Array?proof.bytes:new TextEncoder().encode(proof.body??'');
 if(bytes.byteLength<1||bytes.byteLength>524288)return error('RAW_EVIDENCE_SIZE');
 if(proof.httpStatus!==200)return error('HTTP_NOT_200');
 if(await evidenceDigest(bytes)!==r.evidence_sha256.toLowerCase())return error('EVIDENCE_SHA256_MISMATCH');
 try{
  const report=parseReport(parseDwrHtml(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  const checked=decideReading(report,'GMT-3',r.checked_at);
  if(checked.status!=='published'||checked.level_cm!==r.level_cm||
     checked.observed_at!==r.observed_at||checked.observed_at_raw!==r.observed_at_raw||
     checked.source_sensor!==r.source_sensor||checked.time_basis!==r.time_basis||
     JSON.stringify(checked.warnings??[])!==JSON.stringify(r.warnings??[]))return error('RAW_REPLAY_MISMATCH');
  return {valid:true,bytes,report};
 }catch{return error('RAW_REPLAY_INVALID')}
}
const checkQuery=()=>('INSERT INTO sace_station_checks(station_id,checked_at,status,error_code,error_detail,evidence_sha256,cycle_slot) '+
 'VALUES(?,?,?,?,?,?,?) ON CONFLICT(station_id) DO UPDATE SET '+
 'checked_at=excluded.checked_at,status=excluded.status,error_code=excluded.error_code,'+
 'error_detail=excluded.error_detail,evidence_sha256=excluded.evidence_sha256,cycle_slot=excluded.cycle_slot '+
 'WHERE excluded.checked_at>=sace_station_checks.checked_at');
const insertQuery=()=>('INSERT INTO sace_station_published '+
 '(station_id,source,observed_at,level_cm,observed_at_raw,checked_at,source_url,publication_url,'+
 'evidence_sha256,evidence_ref,source_sensor,time_basis,station_name,station_code,warnings_json,ingested_at) '+
 'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) '+
 'ON CONFLICT(station_id,source,observed_at) DO UPDATE SET '+
 'level_cm=excluded.level_cm,observed_at_raw=excluded.observed_at_raw,'+
 'checked_at=excluded.checked_at,evidence_sha256=excluded.evidence_sha256,'+
 'evidence_ref=excluded.evidence_ref,source_sensor=excluded.source_sensor,'+
 'warnings_json=excluded.warnings_json,ingested_at=excluded.ingested_at '+
 'WHERE excluded.checked_at>sace_station_published.checked_at');
/** rawByStation: Map(id => {bytes:Uint8Array,httpStatus:200}); obrigatório para publicar. */
export async function ingestOfficialReadings(db,contract,{rawByStation=new Map(),now=Date.now(),cycleSlot=null}={}){
 const head=validateOfficialContract(contract,now);
 if(!head.valid) return {ok:false,reason:head.reason,stations:[]};
 const result=[];
 for(const st of STATIONS){
  const r=contract.stations.find(x=>x.station_id===st.id);
  const valid=validateOfficialRecord(r,now);
  let issue=valid.valid?null:valid.reason;
  const proof=rawByStation.get(st.id);
  let attested=null;
  if(!issue&&r.status==='published'){
   attested=await replay(r,proof);
   if(!attested.valid)issue=attested.reason;
  }
  // A troca do hash do relatório completo não é conflito de medição.
  // Cada linha da janela móvel tem identidade própria (fonte/estação/sensor/horário).
  let observations=[];
  if(!issue&&r.status==='published'){
   try{observations=observationsFromReport(attested.report,r.checked_at)}
   catch{issue='INTRA_SENSOR_OBSERVATION_CONFLICT'}
  }
  const effectiveStatus=issue?'invalid':r.status;
  const checkedAt=ISO(r?.checked_at)&&Date.parse(r.checked_at)<=now+300000?
   new Date(r.checked_at).toISOString():new Date(now).toISOString();
  const checks=[st.id,checkedAt,effectiveStatus,issue??r?.error_code??null,issue?issue:r?.error_detail??null,
                HEX.test(r?.evidence_sha256??'')?r.evidence_sha256:null,cycleSlot];
  try{
   const statements=[];
   if(effectiveStatus==='published'){
    statements.push(db.prepare(insertQuery()).bind(st.id,'SGB/SACE',r.observed_at,r.level_cm,
      r.observed_at_raw,checkedAt,r.source_url,r.publication_url,r.evidence_sha256,
      r.evidence_ref??null,r.source_sensor,r.time_basis,r.station_name,r.station_code,
      JSON.stringify(r.warnings??[]),new Date(now).toISOString()));
    statements.push(db.prepare('INSERT OR IGNORE INTO sace_evidence(evidence_sha256,station_id,checked_at,body) VALUES(?,?,?,?)')
      .bind(r.evidence_sha256,st.id,checkedAt,new TextDecoder().decode(attested.bytes)));
    for(const obs of observations)statements.push(versionStatement(db,st.id,obs,{
      checkedAt,sha:r.evidence_sha256,ref:r.evidence_ref??null,ingestedAt:new Date(now).toISOString()}));
   }
   statements.push(db.prepare(checkQuery()).bind(...checks));
   if(db.batch)await db.batch(statements);
   else for(const s of statements)await s.run();
   result.push({station_id:st.id,status:effectiveStatus,reason:issue});
  }catch(e){result.push({station_id:st.id,status:'db_error',reason:String(e.message??e)})}
 }
 return {ok:result.every(r=>r.status!=='db_error'),stations:result};
}
