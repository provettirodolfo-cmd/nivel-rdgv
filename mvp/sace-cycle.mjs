// Coleta backend SACE, sem APIs Node e sem qualquer ligação com fetch de visitantes.
// A ativação depende de COLLECTION_ENABLED=true E de um agendamento externo; ambos em HOLD.
import {STATIONS} from './stations.mjs';
import {CONTRACT,SOURCE_URL,GEOJSON_URL,REPORT_URL,parseDwrHtml,parseReport,decideReading} from './sace-core.mjs';
import {evidenceDigest,ingestOfficialReadings} from './sace-ingest.mjs';
import {stageSaceCloudMaster,loadSaceCloudMaster} from './sace-cloud-master.mjs';
export const SLOT_MS=15*60*1000;
export const slotAt=time=>new Date(Math.floor(time/SLOT_MS)*SLOT_MS).toISOString();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function dwrBody(id){
 return new URLSearchParams([['callCount','1'],['page','/doce/'],['httpSessionId',''],
 ['scriptSessionId','NIVEL-RDGV-MVP01-A'],['windowName',''],
 ['c0-scriptName','RelatorioService'],['c0-methodName','gerarRelatorioVerDados'],['c0-id','0'],
 ['c0-param0','string:tableRelatorio'],['c0-param1','number:24'],['c0-param2','number:'+id],['batchId','0']]).toString();
}
async function timedFetch(fetchImpl,url,init,timeoutMs){
 return fetchImpl(url,{...init,signal:AbortSignal.timeout(timeoutMs)});
}
const clockISO=clock=>new Date(clock()).toISOString();
function blank(st,checkedAt){
 return {station_id:st.id,station_name:st.name,station_code:st.code_ana??null,
 source_station_id:{geojson_feature_id:'pm-'+st.id,point_id:st.id,
 dwr_method:'RelatorioService.gerarRelatorioVerDados',dwr_parameters:{hours:24,point_id:st.id}},
 status:'unavailable',level_cm:null,observed_at:null,observed_at_raw:null,
 source_url:SOURCE_URL,publication_url:REPORT_URL,evidence_sha256:null,evidence_ref:null,
 error_code:null,error_detail:null,checked_at:checkedAt};
}
export async function collectBackendCycle({fetchImpl=fetch,clock=Date.now,timeoutMs=12000,pauseMs=350}={}){
 const checkedAt=clockISO(clock),stations=[],rawByStation=new Map();
 let catalog=null,geoError=null;
 try{
  const response=await timedFetch(fetchImpl,GEOJSON_URL,{method:'GET'},timeoutMs);
  if(response.status!==200)throw Error('GEOJSON_HTTP_'+response.status);
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength>524288)throw Error('GEOJSON_TOO_LARGE');
  catalog=JSON.parse(new TextDecoder().decode(bytes));
  if(!Array.isArray(catalog.features))throw Error('GEOJSON_INVALID_FEATURES');
 }catch(e){geoError=String(e.message??e).slice(0,120)}
 let rateLimited=false;
 for(const st of STATIONS){
  const r=blank(st,clockISO(clock));stations.push(r);
  if(geoError||rateLimited){
   Object.assign(r,{status:'source_error',error_code:geoError?'GEOJSON_UNAVAILABLE':'RATE_LIMITED',
      error_detail:geoError??'HTTP 429: demais consultas adiadas até próximo ciclo.'});
   continue;
  }
  const matches=catalog.features.filter(f=>f?.id==='pm-'+st.id&&f?.properties?.id===st.id);
  if(matches.length!==1||matches[0].properties.nome!==st.name){
   Object.assign(r,{status:'invalid',error_code:'STATION_IDENTITY_MISMATCH',error_detail:'Cadastro SACE sem identidade única'});
   continue;
  }
  if(matches[0].properties.fusoHorario!=='GMT-3'){
   Object.assign(r,{status:'invalid',error_code:'AMBIGUOUS_TIMEZONE',error_detail:'Cadastro não confirmou GMT-3'});
   continue;
  }
  try{
   const response=await timedFetch(fetchImpl,REPORT_URL,{method:'POST',
    headers:{'Content-Type':'text/plain','Referer':SOURCE_URL},body:dwrBody(st.id)},timeoutMs);
   const arrayBuffer=await response.arrayBuffer();
   if(arrayBuffer.byteLength>524288)throw Error('DWR_TOO_LARGE');
   const bytes=new Uint8Array(arrayBuffer),digest=await evidenceDigest(bytes);
   r.checked_at=clockISO(clock);r.evidence_sha256=digest;
   r.evidence_ref='D1:sace_evidence:'+digest;
   rawByStation.set(st.id,{bytes,httpStatus:response.status});
   if(response.status!==200){
    Object.assign(r,{status:'source_error',error_code:'HTTP_'+response.status,error_detail:'HTTP não-200 no relatório SACE'});
    if(response.status===429)rateLimited=true;
   }else{
    Object.assign(r,decideReading(parseReport(parseDwrHtml(new TextDecoder('utf-8',{fatal:true}).decode(bytes))),
       'GMT-3',r.checked_at));
   }
  }catch(e){
   Object.assign(r,{status:r.evidence_sha256?'invalid':'source_error',
    error_code:String(e.message??e).slice(0,80),error_detail:'Falha na resposta da estação'});
  }
  if(pauseMs>0&&!rateLimited)await delay(pauseMs);
 }
 const contract={schema:CONTRACT,source:'SGB/SACE',checked_at:clockISO(clock),
  collector_version:'1.0.1-worker',stations};
 return {contract,rawByStation};
}
/** Não é HTTP endpoint. Só pode ser chamado pelo agendamento (desligado) ou pelo teste local. */
export async function runSaceCycle(env,{clock=Date.now,slotTime=null,fetchImpl=fetch,pauseMs=350}={}){
 if(env?.COLLECTION_ENABLED!=='true'||!env?.DB)return {status:'HOLD',requests:0};
 // Slot é a janela agendada, relógio real atesta quando a consulta aconteceu.
 const slot=slotAt(slotTime??clock());
 const reserve=await env.DB.prepare("INSERT OR IGNORE INTO sace_cycle_runs(cycle_slot,started_at,status) VALUES(?,?,'STARTED')")
  .bind(slot,clockISO(clock)).run();
 let retryErrorSlot=false;
 if(reserve.meta.changes!==1){
  // Only a cloud-backed ERROR slot can be reopened. Completed or active slots
  // remain idempotently reserved. No rewriting history in legacy mode.
  if(env.GDRIVE_MASTER_ENABLED!=='true')return {status:'ALREADY_RESERVED',slot,requests:0};
  const retry=await env.DB.prepare(
   "UPDATE sace_cycle_runs SET status='STARTED',started_at=?,finished_at=NULL "+
   "WHERE cycle_slot=? AND status='ERROR'").bind(clockISO(clock),slot).run();
  if(retry.meta.changes!==1)return {status:'ALREADY_RESERVED',slot,requests:0};
  retryErrorSlot=true;
 }
 try{
  // On recovery, replay the exact verified Drive journal instead of fetching
  // a different SACE response and colliding with an immutable slot.
  const recovered=retryErrorSlot?await loadSaceCloudMaster(env,{slot,fetchImpl,now:clock()}):null;
  const collected=recovered??await collectBackendCycle({clock,fetchImpl,pauseMs});
  const {contract,rawByStation}=collected;
  // Fail closed: the cloud master must durably read back before D1 is touched.
  const staged=recovered??(env.GDRIVE_MASTER_ENABLED==='true'?
   await stageSaceCloudMaster(env,{slot,contract,rawByStation,fetchImpl,now:clock()}):null);
  const outcome=await ingestOfficialReadings(env.DB,staged?.contract??contract,
   {rawByStation,now:clock(),cycleSlot:slot,mirrorOnly:Boolean(staged)});
  const status=outcome.ok?(outcome.stations.every(s=>s.status==='published')?'FINISHED':'PARTIAL'):'ERROR';
  await env.DB.prepare('UPDATE sace_cycle_runs SET status=?,finished_at=? WHERE cycle_slot=?')
   .bind(status,clockISO(clock),slot).run();
  return {status,slot,ingestion:outcome,...(staged?{master:staged.master}:{})};
 }catch(e){
  await env.DB.prepare('UPDATE sace_cycle_runs SET status=?,finished_at=? WHERE cycle_slot=?')
   .bind('ERROR',clockISO(clock),slot).run();
  return {status:'ERROR',slot,reason:String(e.message??e)};
 }
}
