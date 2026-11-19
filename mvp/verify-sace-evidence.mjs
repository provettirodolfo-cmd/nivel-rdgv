// Validador de integridade do pacote coletado, sem consulta à rede.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {STATIONS} from './stations.mjs';
import {CONTRACT,parseDwrHtml,parseReport,decideReading} from './sace-official-collector.mjs';
const dir=process.argv[2];
if(!dir){console.error('Uso: node mvp/verify-sace-evidence.mjs <diretorio-evidencias>');process.exit(2);}
const pkg=JSON.parse(await readFile(join(dir,'official-readings.v1.json'),'utf8'));
const geo=JSON.parse(await readFile(join(dir,'sace-geojson-point.json'),'utf8'));
let replayed=0;
if(pkg.schema!==CONTRACT || pkg.source!=='SGB/SACE' || pkg.stations.length!==8)throw Error('CONTRACT_INVALID');
if(new Set(pkg.stations.map(s=>s.station_id)).size!==8)throw Error('DUPLICATE_ID');
for(const station of STATIONS){
 const r=pkg.stations.find(v=>v.station_id===station.id);
 if(!r || r.station_name!==station.name)throw Error('STATION_MISMATCH '+station.id);
 if(!['published','unavailable','invalid','source_error'].includes(r.status))throw Error('STATUS_INVALID '+station.id);
 if(r.evidence_ref){
  const buffer=await readFile(r.evidence_ref);
  const sha=createHash('sha256').update(buffer).digest('hex');
  if(sha!==r.evidence_sha256)throw Error('HASH_MISMATCH '+station.id);
 }else if(r.evidence_sha256)throw Error('ORPHAN_HASH '+station.id);
 if(r.status==='published'){
  const evidence=await readFile(r.evidence_ref,'utf8');
  const feature=geo.features.find(f=>f.properties.id===station.id && f.id==='pm-'+station.id);
  if(!feature)throw Error('REPLAY_STATION_MISSING '+station.id);
  const replay=decideReading(parseReport(parseDwrHtml(evidence)),feature.properties.fusoHorario,r.checked_at);
  if(replay.status!=='published'||replay.level_cm!==r.level_cm||replay.observed_at!==r.observed_at)
    throw Error('REPLAY_MISMATCH '+station.id);
  replayed++;
  if(!Number.isFinite(r.level_cm)||r.level_cm<0 ||
   !/([+-]\d{2}:\d{2}|Z)$/.test(r.observed_at)||!r.observed_at_raw)
   throw Error('PUBLISHED_INVALID '+station.id);
 }else if(r.level_cm!==null||r.observed_at!==null)throw Error('UNVERIFIED_NUMERIC '+station.id);
}
if(replayed !== pkg.stations.filter(s=>s.status==='published').length)throw Error('REPLAY_COUNT_MISMATCH');
console.log('PASS: eight station identities, statuses, published clocks, evidence hashes and '+replayed+' real raw DWR replays');
