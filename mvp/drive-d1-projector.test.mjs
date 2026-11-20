import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {archiveD1} from './d1-drive-bootstrap.mjs';
import {planDriveToD1} from './drive-d1-projector.mjs';
const schema="CREATE TABLE sace_station_published(station_id INTEGER,source TEXT,source_sensor TEXT,observed_at TEXT,level_cm INTEGER,checked_at TEXT,evidence_sha256 TEXT);";
const row=(level)=>`INSERT INTO sace_station_published VALUES(50,'SGB/SACE','GV Cota (cm) GOES','2026-11-20T10:00:00-03:00',${level},'2026-11-20T14:00:00Z','aabb');`;
test('Drive mirror planner emits no rewrite for unchanged data and one delta for correction',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'rdgv-projector-'));
 try{
  const src=join(tmp,'master.sql'),same=join(tmp,'same.sql'),old=join(tmp,'old.sql');
  writeFileSync(src,schema+'\n'+row(250));
  writeFileSync(same,schema+'\n'+row(250));
  writeFileSync(old,schema+'\n'+row(249));
  const archive=archiveD1(src,join(tmp,'drive'));
  const args={archivePath:archive.path,now:Date.parse('2026-11-20T15:00:00Z')};
  const identical=planDriveToD1({...args,d1SqlPath:same});
  assert.equal(identical.write_operations,0);
  assert.equal(identical.unchanged,1);
  const corrected=planDriveToD1({...args,d1SqlPath:old});
  assert.equal(corrected.write_operations,1);
  assert.equal(corrected.operations[0].kind,'revision');
  assert.equal(corrected.operations[0].level_cm,250);
  assert.equal(corrected.operations[0].evidence_sha256,'aabb');
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
