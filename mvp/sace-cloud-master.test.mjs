import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {STATIONS} from './stations.mjs';
import {stageSaceCloudMaster,loadSaceCloudMaster} from './sace-cloud-master.mjs';
import {runSaceCycle} from './sace-cycle.mjs';
import {ingestOfficialReadings} from './sace-ingest.mjs';

const DIR=process.env.SACE_EVIDENCE_DIR;
const NOW=Date.parse('2026-11-19T12:40:00Z');
const SLOT='2026-11-19T12:30:00.000Z';
const env={GDRIVE_MASTER_FOLDER_ID:'1MX5kGFBB0O7SrThWVT0IgTdhrQAlakbh',
 GDRIVE_OAUTH_CLIENT_ID:'example-client',GDRIVE_OAUTH_CLIENT_SECRET:'example-secret',
 GDRIVE_OAUTH_REFRESH_TOKEN:'example-refresh'};
async function fixture(){
 const contract=JSON.parse(await readFile(join(DIR,'official-readings.v1.json'),'utf8'));
 const rawByStation=new Map();
 for(const st of STATIONS){
  rawByStation.set(st.id,{bytes:new Uint8Array(await readFile(join(DIR,'sace-pm-'+st.id+'.dwr.txt'))),httpStatus:200});
 }
 return {contract,rawByStation};
}
function mockDrive(){
 const files=new Map();let uploads=0,reads=0,tokenCalls=0;
 const response=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
 async function fetchImpl(url,req){
  const u=new URL(url);
  if(u.hostname==='oauth2.googleapis.com'){
   tokenCalls++;assert.equal(req.method,'POST');
   return response({access_token:'fake-token',token_type:'Bearer',expires_in:3600});
  }
  assert.equal(req.headers.Authorization,'Bearer fake-token');
  if(req.method==='GET'&&u.pathname==='/drive/v3/files'){
   const name=u.searchParams.get('q')?.match(/name = '([^']+)'/)?.[1];
   const f=files.get(name);
   return response({files:f?[{id:f.id,name:f.name,appProperties:{sha256:f.sha256},size:String(f.bytes.length)}]:[]});
  }
  if(req.method==='POST'&&u.pathname==='/upload/drive/v3/files'){
   const body=new TextDecoder().decode(req.body);
   const chunks=body.split('\r\n\r\n');
   const meta=JSON.parse(chunks[1].slice(0,chunks[1].indexOf('\r\n--')));
   const raw=chunks[2].slice(0,chunks[2].lastIndexOf('\r\n--'));
   const bytes=new TextEncoder().encode(raw);
   assert.equal(files.has(meta.name),false);
   const f={id:'drive-file-'+String(++uploads).padStart(4,'0'),name:meta.name,
     sha256:meta.appProperties.sha256,bytes};
   files.set(meta.name,f);
   return response({id:f.id,name:f.name,size:String(bytes.length),
    appProperties:{sha256:f.sha256}});
  }
  if(req.method==='GET'&&u.searchParams.get('alt')==='media'){
   reads++;
   const f=[...files.values()].find(x=>u.pathname.endsWith('/'+x.id));
   assert.ok(f);
   return new Response(f.bytes);
  }
  throw Error('UNEXPECTED_CLOUD_REQUEST '+url);
 }
 return {fetchImpl,files,stats:()=>({uploads,reads,tokenCalls})};
}
function d1(){
 const db=new DatabaseSync(':memory:');
 return {db,exec:s=>db.exec(s),prepare(sql){
  const stmt=db.prepare(sql),bind=(...args)=>({
   first:async()=>stmt.get(...args)??null,
   all:async()=>({results:stmt.all(...args)}),
   run:async()=>({meta:{changes:stmt.run(...args).changes}})
  });
  return {...bind(),bind};
 },async batch(stmts){
  db.exec('BEGIN TRANSACTION');
  try{for(const stmt of stmts)await stmt.run();db.exec('COMMIT')}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
}
test('cloud mode refuses missing master folder before a network call',async()=>{
 let calls=0;
 await assert.rejects(stageSaceCloudMaster({},{slot:SLOT,contract:{},rawByStation:new Map(),
  fetchImpl:()=>{calls++}}),/MISSING_CLOUD_MASTER_FOLDER_ID/);
 assert.equal(calls,0);
});
test('cloud: real 8-station SACE replay, immutable raw and cycle journal, idempotent readback',
 {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixture(),drive=mockDrive();
 const input={slot:SLOT,contract,rawByStation,fetchImpl:drive.fetchImpl,now:NOW};
 const first=await stageSaceCloudMaster(env,input);
 assert.equal(first.master.schema,'nivel-rdgv.sace-cloud-cycle.v1');
 assert.equal(first.master.raw_files,8);
 assert.equal(first.master.reused,false);
 assert.equal(drive.stats().uploads,9);
 assert.equal(drive.stats().reads,9);
 const journal=[...drive.files.values()].find(f=>f.name.startsWith('sace-cycle-'));
 const decoded=JSON.parse(new TextDecoder().decode(journal.bytes));
 assert.equal(decoded.contract.stations.length,8);
 assert.equal(decoded.raw_evidence.length,8);
 for(const row of first.contract.stations){
  assert.match(row.evidence_ref,/^GDRIVE:drive-file-/);
 }
 const second=await stageSaceCloudMaster(env,input);
 assert.equal(second.master.reused,true);
 assert.equal(drive.stats().uploads,9);
 assert.equal(drive.stats().reads,18);
 const recovered=await loadSaceCloudMaster(env,{slot:SLOT,fetchImpl:drive.fetchImpl,now:NOW});
 assert.equal(recovered.master.recovered,true);
 assert.deepEqual(recovered.contract,first.contract);
 assert.equal(recovered.rawByStation.size,8);
 assert.equal(drive.stats().reads,27);
 const DB=d1();
 try{
  for(const name of ['0001_mvp.sql','0002_sace_official.sql','0003_sace_evolution.sql'])
   DB.exec(await readFile(new URL('./migrations/'+name,import.meta.url),'utf8'));
  const result=await ingestOfficialReadings(DB,first.contract,
   {rawByStation,now:NOW,cycleSlot:SLOT,mirrorOnly:true});
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.stations.filter(x=>x.status==='published').length,8);
  assert.ok(DB.db.prepare('SELECT count(*) n FROM sace_station_published').get().n>=8);
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_evidence').get().n,0);
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_measurement_revisions').get().n,0);
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_evidence_receipts').get().n,0);
  const count=DB.db.prepare('SELECT count(*) n FROM sace_station_published').get().n;
  await ingestOfficialReadings(DB,second.contract,{rawByStation,now:NOW,cycleSlot:SLOT,mirrorOnly:true});
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_station_published').get().n,count);
 }finally{DB.db.close()}
});
test('cloud: invalid raw SHA is rejected before any Drive or OAuth request',
 {skip:!DIR},async()=>{
 const {contract,rawByStation}=await fixture(),drive=mockDrive();
 const id=STATIONS[0].id,copy=new Uint8Array(rawByStation.get(id).bytes);
 copy[0]=copy[0]===64?65:64;
 rawByStation.set(id,{bytes:copy,httpStatus:200});
 await assert.rejects(stageSaceCloudMaster(env,{slot:SLOT,contract,rawByStation,
  fetchImpl:drive.fetchImpl,now:NOW}),/CLOUD_DIGEST_MISMATCH/);
 assert.equal(drive.stats().tokenCalls,0);
 assert.equal(drive.stats().uploads,0);
});

test('cloud recovery: D1 fails after Drive readback; same slot replays journal without SACE reread',
 {skip:!DIR},async()=>{
 const {rawByStation}=await fixture();
 const geo=await readFile(join(DIR,'sace-geojson-point.json'));
 const DB=d1(),drive=mockDrive();
 for(const name of ['0001_mvp.sql','0002_sace_official.sql','0003_sace_evolution.sql'])
  DB.exec(await readFile(new URL('./migrations/'+name,import.meta.url),'utf8'));
 const originalBatch=DB.batch.bind(DB);
 let inject=true,saceCalls=0;
 DB.batch=async statements=>{
  if(inject){inject=false;throw Error('SIMULATED_D1_OUTAGE')}
  return originalBatch(statements);
 };
 const fetchImpl=async(url,req)=>{
  if(url.startsWith('https://sace.sgb.gov.br/')){
   saceCalls++;
   if(req.method==='GET')return new Response(geo,{status:200});
   const params=new URLSearchParams(req.body);
   const id=Number(params.get('c0-param2').slice('number:'.length));
   return new Response(rawByStation.get(id).bytes,{status:200});
  }
  return drive.fetchImpl(url,req);
 };
 const runtime={...env,DB,COLLECTION_ENABLED:'true',GDRIVE_MASTER_ENABLED:'true'};
 const config={clock:()=>NOW,slotTime:Date.parse(SLOT),fetchImpl,pauseMs:0};
 try{
  const first=await runSaceCycle(runtime,config);
  assert.equal(first.status,'ERROR',JSON.stringify(first));
  assert.equal(saceCalls,9);
  assert.equal(drive.stats().uploads,9);
  const second=await runSaceCycle(runtime,config);
  assert.equal(second.status,'FINISHED',JSON.stringify(second));
  assert.equal(second.master.recovered,true);
  assert.equal(saceCalls,9,'recuperação não coleta novamente o SACE');
  assert.equal(drive.stats().uploads,9,'recuperação não publica arquivos novos');
  const third=await runSaceCycle(runtime,config);
  assert.equal(third.status,'ALREADY_RESERVED');
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_evidence').get().n,0);
  assert.equal(DB.db.prepare('SELECT count(*) n FROM sace_measurement_revisions').get().n,0);
 }finally{DB.db.close()}
});
