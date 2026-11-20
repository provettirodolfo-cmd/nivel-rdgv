// P2: bootstrap a recoverable, immutable Google Drive master snapshot from a verified D1 SQL export.
// CLI: node mvp/d1-drive-bootstrap.mjs <d1-export.sql> <existing-project-drive/originais/BANCO_MESTRE_SACE>
// This never writes to a live D1/Worker. Continuous cloud sync requires separately provisioned OAuth.
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,copyFileSync,rmSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const sha=b=>createHash('sha256').update(b).digest('hex');
const safe=s=>String(s).replace(/[^a-zA-Z0-9_-]/g,'_');
const sourceSqlName='D1_SOURCE_EXPORT.sql';
const n=(value)=>Number(value??0);
const partOf=row=>{
 const date=String(row.observed_at??row.checked_at??row.started_at??row.first_checked_at??row.ingested_at??row.applied_at??'').match(/20\d{2}-\d{2}/)?.[0]??'undated';
 return join(date,safe(row.station_id??'_global')+'.jsonl');
};
export function verifyArchive(root){
 const manifest=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
 if(manifest.schema!=='nivel-rdgv.drive-master-bootstrap.v1')throw Error('ARCHIVE_SCHEMA_MISMATCH');
 const sqlPath=join(root,sourceSqlName);
 if(sha(readFileSync(sqlPath))!==manifest.source_sha256)throw Error('SOURCE_SQL_HASH_MISMATCH');
 let total=0;
 for(const part of manifest.partitions){
  const p=join(root,part.path),bytes=readFileSync(p);
  if(sha(bytes)!==part.sha256||bytes.byteLength!==part.bytes)throw Error('PARTITION_HASH_MISMATCH '+part.path);
  const rows=bytes.toString('utf8').split('\n').filter(Boolean);
  if(rows.length!==part.rows)throw Error('PARTITION_ROW_COUNT_MISMATCH '+part.path);
  for(const line of rows)JSON.parse(line);
  total+=rows.length;
 }
 if(total!==manifest.total_rows)throw Error('ARCHIVE_TOTAL_ROWS_MISMATCH');
 for(const [table,c] of Object.entries(manifest.tables)){
  const found=manifest.partitions.filter(p=>p.table===table).reduce((s,p)=>s+p.rows,0);
  if(found!==c)throw Error('ARCHIVE_TABLE_COUNT_MISMATCH '+table);
 }
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(readFileSync(sqlPath,'utf8'));
  const integrity=db.prepare('PRAGMA integrity_check').get();
  if(integrity.integrity_check!=='ok')throw Error('RESTORE_INTEGRITY_FAIL');
  for(const [table,count] of Object.entries(manifest.tables)){
   const found=db.prepare('SELECT COUNT(*) AS n FROM "'+table.replaceAll('"','""')+'"').get().n;
   if(found!==count)throw Error('RESTORE_TABLE_COUNT_MISMATCH '+table);
  }
 }finally{db.close()}
 return {status:'PASS',source_sha256:manifest.source_sha256,partition_count:manifest.partitions.length,total_rows:total,tables:manifest.tables,manifest_sha256:sha(readFileSync(join(root,'manifest.json')))};
}
export function archiveD1(sqlPath,masterRoot){
 const original=readFileSync(sqlPath),sourceHash=sha(original),target=join(masterRoot,'D1_BOOTSTRAP_'+sourceHash.slice(0,20));
 if(existsSync(target))return {reused:true,path:target,...verifyArchive(target)};
 mkdirSync(masterRoot,{recursive:true});
 const stage=target+'.STAGING_'+process.pid;
 if(existsSync(stage))throw Error('STAGING_ALREADY_EXISTS');
 mkdirSync(stage,{recursive:false});
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(original.toString('utf8'));
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('SOURCE_SQL_INTEGRITY_FAILED');
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  const buckets=new Map(),counts={};
  for(const table of tables){
   const quoted='"'+table.replaceAll('"','""')+'"';
   const count=db.prepare('SELECT COUNT(*) AS n FROM '+quoted).get().n;
   counts[table]=count;
   let found=0;
   for(const row of db.prepare('SELECT * FROM '+quoted).iterate()){
    const rel=join('partitions',safe(table),partOf(row));
    if(!buckets.has(rel))buckets.set(rel,{table,lines:[]});
    buckets.get(rel).lines.push(JSON.stringify(row));
    found++;
   }
   if(count!==found)throw Error('EXPORT_TABLE_COUNT_MISMATCH '+table);
  }
  const partitions=[];
  for(const [relative,item] of [...buckets.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
   const out=join(stage,relative);
   mkdirSync(dirname(out),{recursive:true});
   const bytes=Buffer.from(item.lines.join('\n')+'\n','utf8');
   writeFileSync(out,bytes,{flag:'wx'});
   partitions.push({table:item.table,path:relative.replaceAll('\\','/'),rows:item.lines.length,bytes:bytes.byteLength,sha256:sha(bytes)});
  }
  copyFileSync(sqlPath,join(stage,sourceSqlName));
  const manifest={schema:'nivel-rdgv.drive-master-bootstrap.v1',
   created_at:new Date().toISOString(),source_kind:'verified D1 SQL export',
   source_sha256:sourceHash,source_bytes:original.byteLength,
   identity:'source + station_id + source_sensor + observed_at + revision_no',
   immutable:true,table_count:tables.length,tables:counts,
   total_rows:Object.values(counts).reduce((a,b)=>a+n(b),0),partitions};
  writeFileSync(join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  const proven=verifyArchive(stage);
  renameSync(stage,target);
  return {reused:false,path:target,...proven};
 }catch(e){
  // Delete only this invocation's unpublished staging, never an existing archive or prior data.
  if(existsSync(stage))rmSync(stage,{recursive:true,force:false});
  throw e;
 }finally{db.close()}
}
if(import.meta.url===new URL('file:///'+process.argv[1]?.replaceAll('\\','/')).href){
 const [sqlPath,masterRoot]=process.argv.slice(2);
 if(!sqlPath||!masterRoot)throw Error('USAGE: node d1-drive-bootstrap.mjs <source.sql> <masterRoot>');
 console.log(JSON.stringify(archiveD1(sqlPath,masterRoot),null,2));
}
