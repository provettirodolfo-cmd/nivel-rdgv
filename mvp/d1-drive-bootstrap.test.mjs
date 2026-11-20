import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {archiveD1,verifyArchive} from './d1-drive-bootstrap.mjs';
const sql=`CREATE TABLE sace_measurement_revisions(station_id INTEGER,source TEXT,source_sensor TEXT,observed_at TEXT,revision_no INTEGER,level_cm INTEGER,evidence_sha256 TEXT);
INSERT INTO sace_measurement_revisions VALUES(50,'SGB/SACE','GV Cota (cm) GOES','2026-11-20T09:00:00-03:00',1,250,'sha1');
INSERT INTO sace_measurement_revisions VALUES(50,'SGB/SACE','GV Cota (cm) GOES','2026-11-20T09:00:00-03:00',2,251,'sha2');
CREATE TABLE sace_evidence(station_id INTEGER,checked_at TEXT,body TEXT);
INSERT INTO sace_evidence VALUES(50,'2026-11-20T10:00:00-03:00','<table id="tableRelatorio">original</table>');`;
test('Drive bootstrap preserves revisions, raw evidence, file hashes and restores all rows',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'rdgv-drive-'));
 try{
  const source=join(tmp,'source.sql');writeFileSync(source,sql);
  const dir=join(tmp,'master');
  const first=archiveD1(source,dir);
  assert.equal(first.status,'PASS');assert.equal(first.reused,false);assert.equal(first.total_rows,3);
  assert.equal(first.tables.sace_measurement_revisions,2);
  assert.equal(first.tables.sace_evidence,1);
  const second=archiveD1(source,dir);
  assert.equal(second.reused,true);
  assert.equal(second.manifest_sha256,first.manifest_sha256);
  assert.equal(readdirSync(dir).length,1);
  const manifest=JSON.parse(readFileSync(join(first.path,'manifest.json'),'utf8'));
  assert.ok(manifest.partitions.some(p=>p.path.includes('/50.jsonl')));
  assert.equal(manifest.partitions.reduce((n,p)=>n+p.rows,0),3);
  const part=join(first.path,manifest.partitions[0].path);
  writeFileSync(part,readFileSync(part,'utf8')+'{"tamper":true}\n');
  assert.throws(()=>verifyArchive(first.path),/PARTITION_HASH_MISMATCH/);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
