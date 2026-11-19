// NIVEL RDGV MVP01-A: consulta pública SGB/SACE. Execução manual única; sem cron, D1 ou e-mails.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATIONS } from './stations.mjs';

export const CONTRACT = 'nivel-rdgv.official-readings.v1';
export const SOURCE_URL = 'https://sace.sgb.gov.br/doce/';
export const GEOJSON_URL = SOURCE_URL + 'api/geojson/point';
export const REPORT_URL = SOURCE_URL + 'dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
export const COLLECTOR_VERSION = '1.0.1';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const strip = value => value.replace(/<[^>]*>/g, '').replace(/&(nbsp|#160);/gi, ' ')
  .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();

export function parseDwrHtml(raw) {
  if (/handleBatchException|handleException\(/.test(raw)) throw new Error('DWR_EXCEPTION');
  const m = raw.match(/dwr\.engine\.remote\.handleCallback\("0","0",("(?:\\.|[^"\\])*")\);/s);
  if (!m) throw new Error('DWR_CALLBACK_MISSING');
  // DWR usa escape JavaScript de apóstrofos, não aceito diretamente por JSON.parse.
  const decoded = m[1].replace(/\\'/g, "'");
  let html;
  try { html = JSON.parse(decoded); } catch { throw new Error('DWR_CALLBACK_ENCODING'); }
  if (!html.includes('tableRelatorio') || !/<\/table>/i.test(html)) throw new Error('DWR_REPORT_TABLE_INCOMPLETE');
  return html;
}
export function parseReport(html) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(m => [...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c => strip(c[1])))
    .filter(c => c.length >= 3);
  const header = rows.findIndex(r => r[0]?.toLowerCase() === 'data' && r[1]?.toLowerCase() === 'hora');
  if (header < 0) throw new Error('TABLE_HEADER_MISSING');
  const columns = rows[header].map((v, i) => /\bcota\s*\(cm\)/i.test(v) ? i : -1).filter(i => i >= 0);
  if (columns.length === 0) throw new Error('COTA_CM_COLUMN_MISSING');
  const readings = [];
  let badTimes = 0, partialRows = 0;
  for (const cells of rows.slice(header + 1)) {
    const date = (cells[0] || '').trim(), hour = (cells[1] || '').trim();
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date) || !/^\d{2}:\d{2}$/.test(hour)) continue;
    const instant = parseLocalClock(date, hour);
    if (!instant) { badTimes++; continue; }
    let validCotasInRow = 0;
    for (const col of columns) {
      const rawLevel = (cells[col] || '').replace(/\s/g, '');
      if (!/^(?:\d+)(?:[,.]\d+)?$/.test(rawLevel)) continue;
      const level = Number(rawLevel.replace(',', '.'));
      if (!Number.isFinite(level) || level < 0) continue;
      validCotasInRow++;
      readings.push({level_cm:level, observed_at_raw:date + ' ' + hour,
        observed_at_local:instant, sensor:rows[header][col]});
    }
    if (validCotasInRow === 0) partialRows++;
  }
  return {readings, badTimes, partialRows, columns:columns.map(i => rows[header][i])};
}
function parseLocalClock(date, hour) {
  const [d, m, y] = date.split('/').map(Number), [h, min] = hour.split(':').map(Number);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || h > 23 || min > 59) return null;
  const normalized = new Date(Date.UTC(y, m-1, d, h, min, 0));
  if (normalized.getUTCFullYear() !== y || normalized.getUTCMonth() !== m-1 ||
      normalized.getUTCDate() !== d || normalized.getUTCHours() !== h) return null;
  return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-') +
    'T' + hour + ':00';
}
export function reportHttpAcceptable(status) { return status === 200; }
export function decideReading(parsed, stationTimezone, checkedAt) {
  if (parsed.badTimes && parsed.readings.length)
    return {status:'invalid',error_code:'INVALID_MEASUREMENT_CLOCK',
      error_detail:'Há uma data inválida na mesma tabela; última medição não é certificável.'};
  if (!parsed.readings.length) {
    return {status:parsed.badTimes ? 'invalid' : 'unavailable',
      error_code:parsed.badTimes ? 'INVALID_MEASUREMENT_CLOCK' : 'NO_NUMERIC_COTA',
      error_detail:parsed.badTimes ? 'Linhas com datas inválidas e sem cota validada.' :
        'Tabela oficial sem cota numérica recuperável.'};
  }
  if (stationTimezone !== 'GMT-3')
    return {status:'invalid',error_code:'AMBIGUOUS_TIMEZONE',
      error_detail:'O cadastro SACE não confirma GMT-3 para a estação.'};
  const latest = parsed.readings.sort((a,b)=>b.observed_at_local.localeCompare(a.observed_at_local))[0];
  const same = parsed.readings.filter(r => r.observed_at_local === latest.observed_at_local);
  if (new Set(same.map(r=>r.level_cm)).size > 1)
    return {status:'invalid',error_code:'CONFLICTING_COTA_SENSORS',
      error_detail:'Sensores da cota discordam no horário mais recente.'};
  const at = latest.observed_at_local + '-03:00';
  if (!Number.isFinite(Date.parse(at)) || Date.parse(at) > Date.parse(checkedAt) + 5*60_000)
    return {status:'invalid',error_code:'INVALID_MEASUREMENT_CLOCK',
      error_detail:'Relógio de medição impossível ou posterior à consulta.'};
  return {status:'published',level_cm:latest.level_cm, observed_at:at,
    ...(parsed.partialRows ? {warnings:['PARTIAL_ROWS_WITHOUT_COTA']} : {}),
    observed_at_raw:latest.observed_at_raw,source_sensor:latest.sensor,
    time_basis:'SACE GeoJSON fusoHorario=GMT-3'};
}
function baseRecord(station) {
  return {station_id:station.id, station_name:station.name,
    // Códigos ANA já constantes do catálogo MVP01; não originam a correlação DWR.
    station_code:station.code_ana ?? null,
    source_station_id:{geojson_feature_id:'pm-'+station.id,point_id:station.id,
      dwr_method:'RelatorioService.gerarRelatorioVerDados'},
    status:'unavailable',level_cm:null, observed_at:null, observed_at_raw:null,
    source_url:SOURCE_URL, publication_url:REPORT_URL,
    evidence_sha256:null,evidence_ref:null,error_code:null,error_detail:null};
}
function requestBody(id) {
  return new URLSearchParams([['callCount','1'],['page','/doce/'],
    ['httpSessionId',''],['scriptSessionId','NIVEL-RDGV-MVP01-A'],
    ['windowName',''],['c0-scriptName','RelatorioService'],
    ['c0-methodName','gerarRelatorioVerDados'],['c0-id','0'],
    ['c0-param0','string:tableRelatorio'],['c0-param1','number:24'],
    ['c0-param2','number:'+id],['batchId','0']]).toString();
}
async function fetchBytes(url, init) {
  const startedAt = new Date().toISOString();
  const response = await fetch(url, {...init,signal:AbortSignal.timeout(25_000)});
  const bytes = Buffer.from(await response.arrayBuffer());
  return {response,bytes,started_at:startedAt,ended_at:new Date().toISOString()};
}
async function saveEvidence(dir, filename, result, request) {
  const rawRef=join(dir,filename);
  await writeFile(rawRef,result.bytes);
  await writeFile(rawRef+'.meta.json',JSON.stringify({
    url:request.url,method:request.method,request_body:request.body??null,
    http_status:result.response.status,content_type:result.response.headers.get('content-type'),
    http_date:result.response.headers.get('date'),started_at:result.started_at,
    ended_at:result.ended_at,bytes:result.bytes.length,sha256:digest(result.bytes)
  },null,2));
  return {path:rawRef,sha256:digest(result.bytes)};
}
export async function collectOnce(dir,{pauseMs=500}={}) {
  await mkdir(dir,{recursive:true});
  const startedAt = new Date().toISOString();
  const output = {schema:CONTRACT,source:'SGB/SACE',checked_at:startedAt,
    collector_version:COLLECTOR_VERSION,stations:[]};
  let catalog=null,catalogError=null,geoEvidence=null;
  try {
    const fetchResult = await fetchBytes(GEOJSON_URL,{method:'GET'});
    geoEvidence = await saveEvidence(dir,'sace-geojson-point.json',fetchResult,
      {url:GEOJSON_URL,method:'GET'});
    if (fetchResult.response.status !== 200) throw new Error('GEOJSON_HTTP_'+fetchResult.response.status);
    catalog=JSON.parse(fetchResult.bytes.toString('utf8'));
    if (!Array.isArray(catalog.features)) throw new Error('GEOJSON_INVALID_FEATURES');
  } catch(e) { catalogError=String(e.message||e); }
  for (const st of STATIONS) {
    const record = baseRecord(st);
    output.stations.push(record);
    if (catalogError) {
      Object.assign(record,{status:'source_error',error_code:'GEOJSON_UNAVAILABLE',
        error_detail:catalogError});
      continue;
    }
    const matches = catalog.features.filter(f=>f?.properties?.id===st.id &&
      f?.id==='pm-'+st.id);
    if (matches.length!==1 || matches[0].properties.nome!==st.name) {
      Object.assign(record,{status:'invalid',error_code:'STATION_IDENTITY_MISMATCH',
        error_detail:'Não há correspondência única entre MVP01 e GeoJSON.'});
      continue;
    }
    const body=requestBody(st.id);
    record.source_station_id.dwr_parameters={hours:24,point_id:st.id};
    try {
      const result=await fetchBytes(REPORT_URL,{method:'POST',
        headers:{'Content-Type':'text/plain','Referer':SOURCE_URL},body});
      const evidence=await saveEvidence(dir,'sace-pm-'+st.id+'.dwr.txt',result,
        {url:REPORT_URL,method:'POST',body});
      Object.assign(record,{evidence_sha256:evidence.sha256,evidence_ref:evidence.path,
        checked_at:result.ended_at});
      if (!reportHttpAcceptable(result.response.status)) {
        Object.assign(record,{status:'source_error',error_code:'HTTP_'+result.response.status,
          error_detail:'HTTP não-200 no relatório SACE.'});
      } else {
        const report=parseReport(parseDwrHtml(result.bytes.toString('utf8')));
        Object.assign(record,decideReading(report,matches[0].properties.fusoHorario,result.ended_at));
      }
    } catch(e) {
      Object.assign(record,{status:record.evidence_sha256?'invalid':'source_error',
        error_code:String(e.message||e).slice(0,80),error_detail:String(e.message||e).slice(0,240)});
    }
    if (pauseMs>0) await pause(pauseMs);
  }
  output.checked_at=new Date().toISOString();
  await writeFile(join(dir,'official-readings.v1.json'),JSON.stringify(output,null,2));
  await writeFile(join(dir,'manifest.json'),JSON.stringify({
    collection_started_at:startedAt,collection_ended_at:output.checked_at,
    geojson_sha256:geoEvidence?.sha256||null,geojson_ref:geoEvidence?.path||null,
    station_count:output.stations.length,
    published:output.stations.filter(s=>s.status==='published').length,
    invalid:output.stations.filter(s=>s.status==='invalid').length,
    unavailable:output.stations.filter(s=>s.status==='unavailable').length,
    source_error:output.stations.filter(s=>s.status==='source_error').length
  },null,2));
  return output;
}
if (process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const dest=process.argv[2];
  if(!dest){console.error('Uso: node mvp/sace-official-collector.mjs <diretorio-evidencias>');process.exitCode=2;}
  else collectOnce(dest).then(r=>{
    for(const s of r.stations)console.log(JSON.stringify({id:s.station_id,name:s.station_name,
      status:s.status,cota:s.level_cm,medicao:s.observed_at_raw,error:s.error_code,
      evidence_sha256:s.evidence_sha256}));
  }).catch(e=>{console.error(e);process.exitCode=1;});
}
