// P2: append-only Drive master delta from an older verified D1 snapshot and a newer D1 export.
// Never touches a live database or rewrites the Drive master baseline. Cloud auth/scheduler is separate.
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname,basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {verifyArchive} from './d1-drive-bootstrap.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const q=s=>'"'+s.replaceAll('"','""')+'"';
const safe=s=>String(s).replace(/[^a-zA-Z0-9_-]/g,'_');
const protectedTables=new Set(['sace_measurement_revisions','sace_measurement_versions','sace_evidence','sace_evidence_receipts']);
function open(sql){
 const db=new DatabaseSync(':memory:');
 db.exec(sql);
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('INPUT_SQL_INTEGRITY_FAIL');
 return db;
}
function rows(db,table){return db.prepare('SELECT * FROM '+q(table)).all()}
function pks(db,table){return db.prepare('PRAGMA table_info('+q(table)+')').all().filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name)}
function identity(row,pk){return pk.length?JSON.stringify(pk.map(c=>row[c])):sha(JSON.stringify(row))}
function tableNames(db){return db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name)}
function tableFingerprint(db,table){return sha(rows(db,table).map(r=>JSON.stringify(r)).sort().join('\n'))}
function deltaPath(table,row){
 const text=String(row.observed_at??row.checked_at??row.started_at??row.first_checked_at??row.ingested_at??row.applied_at??'');
 const month=text.match(/20\d{2}-\d{2}/)?.[0]??'undated';
 return join('increments',safe(table),month,safe(row.station_id??'_global')+'.jsonl');
}
function applyDelta(db,record){
 const {table,pk,row,operation,previous_sha256}=record;
 const cols=Object.keys(row),where=pk.map(k=>q(k)+'=?').join(' AND ');
 if(operation==='replace'){
  if(!pk.length)throw Error('REPLACE_REQUIRES_PRIMARY_KEY '+table);
  const prior=db.prepare('SELECT * FROM '+q(table)+' WHERE '+where).get(...pk.map(k=>row[k]));
  if(!prior||sha(JSON.stringify(prior))!==previous_sha256)throw Error('REVISION_PRIOR_HASH_MISMATCH '+table);
  const set=cols.map(c=>q(c)+'=?').join(',');
  const result=db.prepare('UPDATE '+q(table)+' SET '+set+' WHERE '+where).run(...cols.map(c=>row[c]),...pk.map(k=>row[k]));
  if(result.changes!==1)throw Error('REPLACE_ROWCOUNT_MISMATCH '+table);
 }else if(operation==='insert'){
  db.prepare('INSERT INTO '+q(table)+' ('+cols.map(q).join(',')+') VALUES ('+cols.map(()=>'?').join(',')+')').run(...cols.map(c=>row[c]));
 }else throw Error('INVALID_DELTA_OPERATION');
}
export function verifyIncrement(baseArchive,incrementDir,newSqlPath){
 const baseline=verifyArchive(baseArchive);
 const manifest=JSON.parse(readFileSync(join(incrementDir,'manifest.json'),'utf8'));
 if(manifest.schema!=='nivel-rdgv.drive-master-increment.v1'||
    manifest.baseline_manifest_sha256!==baseline.manifest_sha256)throw Error('BASELINE_MISMATCH');
 const currentSql=readFileSync(newSqlPath);
 if(sha(currentSql)!==manifest.current_sql_sha256)throw Error('CURRENT_SQL_HASH_MISMATCH');
 const actual=open(currentSql.toString('utf8')),replay=open(readFileSync(join(baseArchive,'D1_SOURCE_EXPORT.sql'),'utf8'));
 try{
  const all=[];
  for(const p of manifest.partitions){
   const bytes=readFileSync(join(incrementDir,p.path));
   if(bytes.byteLength!==p.bytes||sha(bytes)!==p.sha256)throw Error('INCREMENT_PARTITION_HASH_FAIL '+p.path);
   const batch=bytes.toString('utf8').split('\n').filter(Boolean).map(JSON.parse);
   if(batch.length!==p.operations)throw Error('INCREMENT_PARTITION_COUNT_FAIL '+p.path);
   all.push(...batch);
  }
  if(all.length!==manifest.new_rows+manifest.updated_rows)throw Error('INCREMENT_TOTAL_MISMATCH');
  for(const item of all)applyDelta(replay,item);
  for(const table of tableNames(actual)){
   if(rows(replay,table).length!==manifest.table_counts[table]||
      tableFingerprint(replay,table)!==tableFingerprint(actual,table))throw Error('RESTORE_DRIFT '+table);
  }
  return {status:'PASS',new_rows:manifest.new_rows,updated_rows:manifest.updated_rows,
   partition_count:manifest.partitions.length,baseline_manifest_sha256:baseline.manifest_sha256,
   current_sql_sha256:manifest.current_sql_sha256,manifest_sha256:sha(readFileSync(join(incrementDir,'manifest.json')))};
 }finally{actual.close();replay.close()}
}
export function makeIncrement(baseArchive,newSqlPath,masterRoot){
 const baseline=verifyArchive(baseArchive),input=readFileSync(newSqlPath),currentSha=sha(input);
 const target=join(masterRoot,'D1_INCREMENT_'+baseline.source_sha256.slice(0,12)+'_'+currentSha.slice(0,16));
 if(existsSync(target))return {reused:true,path:target,...verifyIncrement(baseArchive,target,newSqlPath)};
 const a=open(readFileSync(join(baseArchive,'D1_SOURCE_EXPORT.sql'),'utf8'),),b=open(input.toString('utf8'));
 const stage=target+'.STAGING_'+process.pid;
 if(existsSync(stage))throw Error('STAGING_ALREADY_EXISTS');
 mkdirSync(masterRoot,{recursive:true});
 mkdirSync(stage,{recursive:false});
 try{
  const oldTables=tableNames(a),newTables=tableNames(b);
  if(JSON.stringify(oldTables)!==JSON.stringify(newTables))throw Error('SCHEMA_TABLES_CHANGED');
  const buckets=new Map(),counts={},types={insert:0,replace:0};
  for(const table of newTables){
   const pk=pks(b,table),before=new Map(rows(a,table).map(r=>[identity(r,pk),r]));
   const after=rows(b,table);
   counts[table]=after.length;
   for(const r of after){
    const id=identity(r,pk),old=before.get(id);
    if(old!==undefined)before.delete(id);
    if(old!==undefined&&JSON.stringify(old)===JSON.stringify(r))continue;
    const operation=old===undefined?'insert':'replace';
    if(operation==='replace'&&protectedTables.has(table))throw Error('IMMUTABLE_HISTORY_CHANGED '+table);
    if(operation==='replace'&&!pk.length)throw Error('UNKEYED_MUTATION '+table);
    const rel=deltaPath(table,r);
    if(!buckets.has(rel))buckets.set(rel,[]);
    buckets.get(rel).push({table,operation,pk,row:r,
      ...(old===undefined?{}:{previous_sha256:sha(JSON.stringify(old))})});
    types[operation]++;
   }
   if(before.size)throw Error('HISTORICAL_DELETION_BLOCKED '+table+' '+before.size);
  }
  const partitions=[];
  for(const [relative,batch] of [...buckets].sort((x,y)=>x[0].localeCompare(y[0]))){
   const fp=join(stage,relative),bytes=Buffer.from(batch.map(x=>JSON.stringify(x)).join('\n')+'\n');
   mkdirSync(dirname(fp),{recursive:true});
   writeFileSync(fp,bytes,{flag:'wx'});
   partitions.push({path:relative.replaceAll('\\','/'),operations:batch.length,bytes:bytes.length,sha256:sha(bytes)});
  }
  const manifest={schema:'nivel-rdgv.drive-master-increment.v1',created_at:new Date().toISOString(),
   baseline_manifest_sha256:baseline.manifest_sha256,baseline_source_sha256:baseline.source_sha256,
   current_sql_sha256:currentSha,current_sql_bytes:input.length,current_sql_filename:basename(newSqlPath),
   new_rows:types.insert,updated_rows:types.replace,table_counts:counts,
   partitions,immutable:true,append_only:true};
  writeFileSync(join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  const proof=verifyIncrement(baseArchive,stage,newSqlPath);
  renameSync(stage,target);
  return {reused:false,path:target,...proof};
 }catch(e){
  if(existsSync(stage))rmSync(stage,{recursive:true,force:false});
  throw e;
 }finally{a.close();b.close()}
}
if(import.meta.url===new URL('file:///'+process.argv[1]?.replaceAll('\\','/')).href){
 const [baseArchive,newSqlPath,masterRoot]=process.argv.slice(2);
 if(!baseArchive||!newSqlPath||!masterRoot)throw Error('USAGE: node d1-drive-increment.mjs <baseArchive> <nextExport.sql> <masterRoot>');
 console.log(JSON.stringify(makeIncrement(baseArchive,newSqlPath,masterRoot),null,2));
}
