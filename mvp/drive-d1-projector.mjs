// Offline contract for the incremental, reduced Drive -> D1 public projection.
// Live Drive authentication and scheduling must be configured before this can become a cloud job.
// The planner never writes to D1. Input must be a verified immutable Drive archive and local D1 export.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {verifyArchive} from './d1-drive-bootstrap.mjs';
const KEY=(r)=>[r.station_id,r.source,r.observed_at].join('\u001f');
function loadTable(archive,manifest,table){
 const rows=[];
 for(const p of manifest.partitions.filter(x=>x.table===table)){
  const content=readFileSync(join(archive,p.path),'utf8');
  for(const line of content.split('\n'))if(line.trim())rows.push(JSON.parse(line));
 }
 return rows;
}
export function planDriveToD1({archivePath,d1SqlPath,now=Date.now(),windowHours=720}){
 if(!Number.isFinite(now)||windowHours<24||windowHours>720)throw Error('INVALID_WINDOW');
 const archive=verifyArchive(archivePath),manifest=JSON.parse(readFileSync(join(archivePath,'manifest.json'),'utf8'));
 const cutoff=now-windowHours*3600000;
 const source=loadTable(archivePath,manifest,'sace_station_published').filter(r=>
  r.source==='SGB/SACE'&&Number.isFinite(Date.parse(r.observed_at))&&
  Date.parse(r.observed_at)>=cutoff&&Date.parse(r.observed_at)<=now+300000);
 const latest=new Map();
 for(const row of source){
  const key=KEY(row),old=latest.get(key);
  if(!old||Date.parse(old.checked_at)<Date.parse(row.checked_at))latest.set(key,row);
  else if(old.level_cm!==row.level_cm&&old.checked_at===row.checked_at)throw Error('AMBIGUOUS_REVISION');
 }
 const db=new DatabaseSync(':memory:');
 let mirror;
 try{
  db.exec(readFileSync(d1SqlPath,'utf8'));
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('MIRROR_NOT_INTEGRAL');
  const sql='SELECT station_id,source,observed_at,level_cm,source_sensor,checked_at FROM sace_station_published';
  mirror=new Map(db.prepare(sql).all().map(r=>[KEY(r),r]));
 }finally{db.close()}
 const operations=[];
 for(const [key,row] of latest){
  const old=mirror.get(key);
  if(old&&old.level_cm===row.level_cm&&old.source_sensor===row.source_sensor)continue;
  if(old&&Date.parse(old.checked_at)>Date.parse(row.checked_at))continue;
  operations.push({kind:old?'revision':'new',station_id:row.station_id,source:row.source,
   source_sensor:row.source_sensor,observed_at:row.observed_at,level_cm:row.level_cm,
   checked_at:row.checked_at,evidence_sha256:row.evidence_sha256,
   evidence_ref:row.evidence_ref,observed_at_raw:row.observed_at_raw,
   publication_url:row.publication_url,source_url:row.source_url,time_basis:row.time_basis,
   station_name:row.station_name,station_code:row.station_code,
   warnings_json:row.warnings_json,ingested_at:row.ingested_at});
 }
 operations.sort((a,b)=>a.observed_at.localeCompare(b.observed_at)||a.station_id-b.station_id);
 return {schema:'nivel-rdgv.drive-to-d1-delta.v1',source_manifest_sha256:archive.manifest_sha256,
  window_hours:windowHours,cutoff:new Date(cutoff).toISOString(),source_rows:source.length,
  eligible_rows:latest.size,operations,write_operations:operations.length,
  unchanged:latest.size-operations.length};
}
