// P2: the 24-hour SACE report is a batch of individual, immutable measurement identities.
// Bound JSON1 input avoids hundreds of D1 statements and remains a single station transaction.
const SOURCE='SGB/SACE';
const keyOf=r=>r.source_sensor+'\u001f'+r.observed_at;
const dataKey=r=>r.observed_at;
const fields=(pairs)=>pairs.map(([name,type])=>type==='number'?
 'CAST(json_extract(value,\'$.'+name+'\') AS REAL)':
 'json_extract(value,\'$.'+name+'\')').join(',');
function insertJson(db,table,pairs,rows,postfix=''){
 if(!rows.length)return null;
 const names=pairs.map(([name])=>name).join(',');
 const sql='INSERT '+(postfix==='IGNORE'?'OR IGNORE ':'')+
  'INTO '+table+' ('+names+') SELECT '+fields(pairs)+' FROM json_each(?) WHERE 1 '+
  (postfix==='IGNORE'?'':postfix);
 return db.prepare(sql).bind(JSON.stringify(rows));
}
const revisionFields=[
 ['station_id','number'],['source'],['source_sensor'],['observed_at'],
 ['revision_no','number'],['level_cm','number'],['observed_at_raw'],
 ['checked_at'],['evidence_sha256'],['evidence_ref'],['time_basis'],['ingested_at']
];
const receiptFields=[
 ['station_id','number'],['evidence_sha256'],['first_checked_at'],['source'],
 ['source_sensor'],['observed_at'],['revision_no','number']
];
const publishedFields=[
 ['station_id','number'],['source'],['observed_at'],['level_cm','number'],
 ['observed_at_raw'],['checked_at'],['source_url'],['publication_url'],
 ['evidence_sha256'],['evidence_ref'],['source_sensor'],['time_basis'],
 ['station_name'],['station_code'],['warnings_json'],['ingested_at']
];
const projectionUpsert='ON CONFLICT(station_id,source,observed_at) DO UPDATE SET '+
 'level_cm=excluded.level_cm,observed_at_raw=excluded.observed_at_raw,'+
 'checked_at=excluded.checked_at,evidence_sha256=excluded.evidence_sha256,'+
 'evidence_ref=excluded.evidence_ref,source_sensor=excluded.source_sensor,'+
 'warnings_json=excluded.warnings_json,ingested_at=excluded.ingested_at '+
 'WHERE excluded.checked_at>=sace_station_published.checked_at '+
 'AND (excluded.level_cm!=sace_station_published.level_cm OR '+
      'excluded.source_sensor!=sace_station_published.source_sensor)';

/** Build all writes for one attested DWR response; do not run them separately. */
export async function buildSaceRevisionBatch(db,r,report,checkedAt,ingestedAt,{mirrorOnly=false}={}){
 const unique=new Map(),ambiguous=new Set();
 for(const item of report.readings){
  const observed_at=item.observed_at_local+'-03:00';
  const ms=Date.parse(observed_at);
  if(!Number.isFinite(ms)||ms>Date.parse(checkedAt)+300000||
     !Number.isFinite(item.level_cm)||item.level_cm<0||item.level_cm>2000||
     typeof item.sensor!=='string'||!item.sensor.includes('Cota (cm)'))continue;
  const entry={
   station_id:r.station_id,source:SOURCE,source_sensor:item.sensor,
   observed_at,level_cm:item.level_cm,observed_at_raw:item.observed_at_raw,
   checked_at:checkedAt,evidence_sha256:r.evidence_sha256,
   evidence_ref:r.evidence_ref??null,time_basis:r.time_basis,ingested_at:ingestedAt,
   source_url:r.source_url,publication_url:r.publication_url,
   station_name:r.station_name,station_code:r.station_code,
   warnings_json:JSON.stringify(r.warnings??[])
  };
  const key=keyOf(entry),old=unique.get(key);
  if(old&&old.level_cm!==entry.level_cm)ambiguous.add(key);
  else if(!old)unique.set(key,entry);
 }
 for(const key of ambiguous)unique.delete(key);
 // The last reading on the contract must be one of the individually attested rows.
 const current=unique.get(r.source_sensor+'\u001f'+r.observed_at);
 if(!current||current.level_cm!==r.level_cm)throw Error('ATTESTED_CURRENT_NOT_IN_REPORT');
 const entries=[...unique.values()].sort((a,b)=>a.observed_at.localeCompare(b.observed_at)||
  a.source_sensor.localeCompare(b.source_sensor));
 const oldest=entries[0].observed_at,newest=entries.at(-1).observed_at;
 const prior=mirrorOnly?{results:[]}:await db.prepare('SELECT source_sensor,observed_at,revision_no,level_cm '+
  'FROM sace_measurement_revisions WHERE station_id=? AND source=? '+
  'AND observed_at>=? AND observed_at<=? '+
  'ORDER BY source_sensor,observed_at,revision_no DESC')
  .bind(r.station_id,SOURCE,oldest,newest).all();
 const last=new Map();
 for(const row of prior.results??[]){
  const key=keyOf(row);
  if(!last.has(key))last.set(key,row);
 }
 const revisions=[],receipts=[],byTime=new Map();
 for(const row of entries){
  const key=keyOf(row),old=last.get(key);
  const revision_no=old?.level_cm===row.level_cm?old.revision_no:(old?.revision_no??0)+1;
  if(!old||old.level_cm!==row.level_cm){
   revisions.push({...row,revision_no});
   // A moving DWR hash is provenance, not a new measurement receipt.
   receipts.push({...row,revision_no,first_checked_at:checkedAt});
  }
  const k=dataKey(row);
  if(!byTime.has(k))byTime.set(k,[]);
  byTime.get(k).push(row);
 }
 // The query timestamp lives in sace_station_checks; do not rewrite unchanged history.
 const existingProjection=await db.prepare(
  'SELECT observed_at,source_sensor,level_cm,checked_at '+
  'FROM sace_station_published WHERE station_id=? AND source=? '+
  'AND observed_at>=? AND observed_at<=?')
  .bind(r.station_id,SOURCE,oldest,newest).all();
 const existingByTime=new Map((existingProjection.results??[]).map(row=>[row.observed_at,row]));
 const projected=[];
 for(const group of byTime.values()){
  // Never pick an arbitrary sensor when contemporaneous cotas disagree.
  if(new Set(group.map(row=>row.level_cm)).size!==1)continue;
  const selected=group.find(row=>row.source_sensor===r.source_sensor)??group[0];
  const old=existingByTime.get(selected.observed_at);
  if(old&&old.level_cm===selected.level_cm&&old.source_sensor===selected.source_sensor)continue;
  if(old&&Date.parse(old.checked_at)>Date.parse(selected.checked_at))continue;
  projected.push(selected);
 }
 const statements=[];
 const revisionInsert=insertJson(db,'sace_measurement_revisions',revisionFields,revisions);
 const receiptInsert=insertJson(db,'sace_evidence_receipts',receiptFields,receipts,'IGNORE');
 const projectionInsert=insertJson(db,'sace_station_published',publishedFields,projected,projectionUpsert);
 if(!mirrorOnly&&revisionInsert)statements.push(revisionInsert);
 if(!mirrorOnly&&receiptInsert)statements.push(receiptInsert);
 if(projectionInsert)statements.push(projectionInsert);
 return {statements,accepted:entries.length,revisions:revisions.length,
  ambiguous:ambiguous.size,projected:projected.length};
}
