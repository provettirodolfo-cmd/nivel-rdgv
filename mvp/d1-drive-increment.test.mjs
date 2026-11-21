import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {archiveD1} from './d1-drive-bootstrap.mjs';
import {makeIncrement,verifyIncrement} from './d1-drive-increment.mjs';
const schema=`CREATE TABLE sace_measurement_revisions(station_id INTEGER,source TEXT,source_sensor TEXT,observed_at TEXT,revision_no INTEGER,level_cm INTEGER,PRIMARY KEY(station_id,source,source_sensor,observed_at,revision_no));
CREATE TABLE sace_station_checks(station_id INTEGER PRIMARY KEY,checked_at TEXT,status TEXT);`;
const r1="INSERT INTO sace_measurement_revisions VALUES(50,'SGB/SACE','GOES','2026-11-20T10:00:00-03:00',1,230);";
const r2="INSERT INTO sace_measurement_revisions VALUES(50,'SGB/SACE','GOES','2026-11-20T10:00:00-03:00',2,231);";
const check1="INSERT INTO sace_station_checks VALUES(50,'2026-11-20T13:10:00Z','STARTED');";
const check2="INSERT INTO sace_station_checks VALUES(50,'2026-11-20T13:15:00Z','FINISHED');";
test('Drive incremental is append-only, replayable, idempotent and blocks missing historical observations',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'rdgv-increment-'));
 try{
  const earlier=join(tmp,'earlier.sql'),later=join(tmp,'later.sql'),deletion=join(tmp,'deletion.sql');
  writeFileSync(earlier,schema+'\n'+r1+'\n'+check1);
  writeFileSync(later,schema+'\n'+r1+'\n'+r2+'\n'+check2);
  writeFileSync(deletion,schema+'\n'+check2);
  const master=join(tmp,'master'),baseline=archiveD1(earlier,master);
  const first=makeIncrement(baseline.path,later,master);
  assert.equal(first.status,'PASS');
  assert.equal(first.new_rows,1);
  assert.equal(first.updated_rows,1);
  assert.equal(first.reused,false);
  const replay=makeIncrement(baseline.path,later,master);
  assert.equal(replay.reused,true);
  assert.equal(replay.manifest_sha256,first.manifest_sha256);
  assert.ok(existsSync(join(first.path,'manifest.json')));
  assert.throws(()=>makeIncrement(baseline.path,deletion,master),/HISTORICAL_DELETION_BLOCKED/);
  const manifest=JSON.parse(readFileSync(join(first.path,'manifest.json'),'utf8'));
  assert.equal(manifest.partitions.length,2);
  const f=join(first.path,manifest.partitions[0].path);
  writeFileSync(f,readFileSync(f,'utf8')+'{"bad":true}\n');
  assert.throws(()=>verifyIncrement(baseline.path,first.path,later),/INCREMENT_PARTITION_HASH_FAIL/);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
