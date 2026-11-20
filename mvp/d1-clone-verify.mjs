// NIVEL RDGV P2: non-destructive verification against an exported D1 SQL snapshot.
// Usage: node d1-clone-verify.mjs <backup.sql> <migration.sql> <clone.sqlite> <report.json>
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

const [exportArg,migrationArg,cloneArg,reportArg]=process.argv.slice(2);
if(![exportArg,migrationArg,cloneArg,reportArg].every(Boolean)) {
  throw new Error('Expected backup.sql, migration.sql, clone.sqlite, report.json');
}
const [exportPath,migrationPath,clonePath,reportPath]=
  [exportArg,migrationArg,cloneArg,reportArg].map(x=>resolve(x));
if(new Set([exportPath,migrationPath,clonePath,reportPath]).size!==4) {
  throw new Error('All four paths must be distinct');
}
if(existsSync(clonePath)||existsSync(reportPath)) {
  throw new Error('Clone/report target exists: refusing overwrite');
}
const hash=buf=>createHash('sha256').update(buf).digest('hex').toUpperCase();
const sql=readFileSync(exportPath);
const migration=readFileSync(migrationPath,'utf8');
const sqlite=new DatabaseSync(clonePath);
let success=false;

function ident(s) {return '"'+s.replaceAll('"','""')+'"';}
function tableNames(){
  return sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all().map(x=>x.name);
}
function count(t){
  return sqlite.prepare('SELECT COUNT(*) n FROM '+ident(t)).get().n;
}
function normalize(v){
  if(v instanceof Uint8Array)return 'blob:'+Buffer.from(v).toString('hex');
  if(typeof v==='bigint')return v.toString();
  return v;
}
function tableDigest(t){
  const rows=sqlite.prepare('SELECT * FROM '+ident(t)).all();
  const serialized=rows.map(row=>{
    const ordered={};
    for(const key of Object.keys(row).sort())ordered[key]=normalize(row[key]);
    return JSON.stringify(ordered);
  }).sort();
  return hash(Buffer.from(serialized.join('\n')));
}
function state(){
  const tables=tableNames();
  return Object.fromEntries(tables.map(t=>[t,{rows:count(t),sha256:tableDigest(t)}]));
}
function integrity(){
  const check=sqlite.prepare('PRAGMA integrity_check').all().map(x=>Object.values(x)[0]);
  const fk=sqlite.prepare('PRAGMA foreign_key_check').all();
  return {sqlite_check:check,foreign_key_violations:fk.length};
}
try{
  sqlite.exec(sql.toString('utf8'));
  const before=state();
  const beforeIntegrity=integrity();
  if(!before.sace_evidence||!before.sace_station_published){
    throw new Error('Production SQL did not include required SACE tables');
  }
  const alreadyMigrated=Boolean(before.sace_measurement_versions);
  sqlite.exec(migration);
  const after=state();
  const onceIntegrity=integrity();
  const added=Object.keys(after).filter(k=>!before[k]);
  const modified=Object.keys(before).filter(k=>!after[k]||
    before[k].rows!==after[k].rows||before[k].sha256!==after[k].sha256);
  const baselineMissing=sqlite.prepare(
    'SELECT COUNT(*) n FROM sace_station_published p WHERE NOT EXISTS ('+
    'SELECT 1 FROM sace_measurement_versions v WHERE v.source=p.source '+
    'AND v.station_id=p.station_id AND v.source_sensor=p.source_sensor '+
    'AND v.observed_at=p.observed_at AND v.revision_no=1 '+
    'AND v.level_cm=p.level_cm)').get().n;
  sqlite.exec(migration);
  const twice=state();
  const twiceIntegrity=integrity();
  const idempotent=JSON.stringify(after)===JSON.stringify(twice);
  const preserved=modified.length===0;
  const integrityPass=[beforeIntegrity,onceIntegrity,twiceIntegrity].every(
    x=>x.sqlite_check.length===1&&x.sqlite_check[0]==='ok') &&
    beforeIntegrity.foreign_key_violations===onceIntegrity.foreign_key_violations &&
    onceIntegrity.foreign_key_violations===twiceIntegrity.foreign_key_violations;
  const ok=preserved&&baselineMissing===0&&idempotent&&integrityPass;
  sqlite.close();
  const report={
    status:ok?'PASS':'FAIL', mode:'local-isolated-sqlite-clone',
    backup:{path:exportPath,bytes:sql.length,sha256:hash(sql)},
    migration:{path:migrationPath,sha256:hash(Buffer.from(migration))},
    clone:{path:clonePath,bytes:statSync(clonePath).size},
    already_migrated:alreadyMigrated,added_tables:added,
    existing_tables_modified:modified,baseline_missing:baselineMissing,
    migration_idempotent:idempotent,integrity_pass:integrityPass,
    integrity:{before:beforeIntegrity,after_once:onceIntegrity,after_twice:twiceIntegrity},
    before,after,after_twice:twice
  };
  writeFileSync(reportPath,JSON.stringify(report,null,2));
  console.log(JSON.stringify({
    status:report.status,backup_sha256:report.backup.sha256,
    old_tables:Object.keys(before).length,added_tables:added,
    existing_tables_modified:modified,baseline_missing:baselineMissing,
    migration_idempotent:idempotent,integrity_pass:integrityPass,
    published_before:before.sace_station_published.rows,
    evidence_before:before.sace_evidence.rows,
    versions_after:after.sace_measurement_versions?.rows,
    clone_bytes:report.clone.bytes,
    report_path:reportPath
  },null,2));
  success=ok;
}catch(e){
  try{sqlite.close()}catch{}
  console.error('D1_CLONE_VALIDATION_ERROR: '+String(e?.stack||e));
  process.exitCode=1;
}
if(!success)process.exitCode=1;
