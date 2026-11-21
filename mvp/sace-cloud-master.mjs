// T06: stage verified SACE source material in the existing Google Drive master.
// No D1 history is written until every immutable Drive object passes readback.
// Activation is opt-in; credentials are stored only in Cloudflare secrets.
import {refreshDriveToken,putImmutableDriveFile,readImmutableDriveFile} from './drive-cloud-transport.mjs';
import {validateOfficialContract,validateOfficialRecord,evidenceDigest} from './sace-ingest.mjs';
import {parseDwrHtml,parseReport,decideReading} from './sace-core.mjs';

const enc=new TextEncoder();
const HEX=/^[a-f0-9]{64}$/i;
function bytesOf(proof){
 if(proof?.bytes instanceof Uint8Array)return proof.bytes;
 if(proof?.bytes instanceof ArrayBuffer)return new Uint8Array(proof.bytes);
 throw Error('CLOUD_RAW_EVIDENCE_REQUIRED');
}
function verifiedPublished(row,bytes){
 if(bytes.length===0||bytes.length>524288)throw Error('CLOUD_RAW_EVIDENCE_SIZE');
 const parsed=parseReport(parseDwrHtml(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
 const reading=decideReading(parsed,'GMT-3',row.checked_at);
 if(reading.status!=='published'||reading.level_cm!==row.level_cm||
    reading.observed_at!==row.observed_at||reading.source_sensor!==row.source_sensor||
    reading.observed_at_raw!==row.observed_at_raw||
    JSON.stringify(reading.warnings??[])!==JSON.stringify(row.warnings??[]))
  throw Error('CLOUD_RAW_REPLAY_MISMATCH');
}
export async function stageSaceCloudMaster(env,{slot,contract,rawByStation,fetchImpl=fetch,now=Date.now()}){
 const folderId=env?.GDRIVE_MASTER_FOLDER_ID;
 if(typeof folderId!=='string'||!folderId.trim())throw Error('MISSING_CLOUD_MASTER_FOLDER_ID');
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(slot))throw Error('INVALID_CLOUD_SLOT');
 if(!validateOfficialContract(contract,now).valid)throw Error('INVALID_CLOUD_CONTRACT');
 const evidence=[];
 for(const row of contract.stations){
  const validity=validateOfficialRecord(row,now);
  if(!validity.valid)throw Error('INVALID_CLOUD_RECORD_'+row.station_id+'_'+validity.reason);
  const proof=rawByStation.get(row.station_id);
  if(row.status==='published'&&(!proof||proof.httpStatus!==200))throw Error('CLOUD_RAW_EVIDENCE_REQUIRED_'+row.station_id);
  if(!proof)continue;
  const bytes=bytesOf(proof),sha256=await evidenceDigest(bytes);
  if(row.evidence_sha256&&!HEX.test(row.evidence_sha256))throw Error('CLOUD_INVALID_DIGEST');
  if(row.evidence_sha256&&row.evidence_sha256.toLowerCase()!==sha256)throw Error('CLOUD_DIGEST_MISMATCH');
  if(row.status==='published')verifiedPublished(row,bytes);
  evidence.push({station_id:row.station_id,sha256,bytes,http_status:proof.httpStatus});
 }
 // Validate the full batch BEFORE obtaining a token or uploading any record.
 const {accessToken}=await refreshDriveToken(env,{fetchImpl});
 const files=new Map(),references=[];
 for(const record of evidence){
  if(!files.has(record.sha256)){
   const name='sace-raw-'+record.sha256+'.dwr';
   const uploaded=await putImmutableDriveFile({accessToken,folderId,name,body:record.bytes,fetchImpl});
   if(uploaded.sha256!==record.sha256)throw Error('CLOUD_RAW_READBACK_SHA_MISMATCH');
   files.set(record.sha256,uploaded);
  }
  references.push({station_id:record.station_id,sha256:record.sha256,
    drive_file_id:files.get(record.sha256).id,http_status:record.http_status});
 }
 const durableContract=structuredClone(contract);
 for(const row of durableContract.stations){
  if(row.status!=='published')continue;
  const ref=references.find(x=>x.station_id===row.station_id);
  if(!ref)throw Error('CLOUD_MISSING_PUBLISHED_RAW');
  row.evidence_ref='GDRIVE:'+ref.drive_file_id;
 }
 const journal={schema:'nivel-rdgv.sace-cloud-cycle.v1',slot,source:'SGB/SACE',
  contract:durableContract,raw_evidence:references};
 const name='sace-cycle-'+slot.replaceAll(/[^A-Za-z0-9]/g,'')+'.json';
 const upload=await putImmutableDriveFile({accessToken,folderId,name,
  body:enc.encode(JSON.stringify(journal)+'\n'),fetchImpl});
 return {contract:durableContract,master:{schema:journal.schema,slot,
  drive_file_id:upload.id,sha256:upload.sha256,raw_files:files.size,reused:upload.reused}};
}

/** Recover a previously staged slot from Drive, verifying every referenced raw file.
 * Returns null only when no complete cycle journal exists.
 */
export async function loadSaceCloudMaster(env,{slot,fetchImpl=fetch,now=Date.now()}){
 const folderId=env?.GDRIVE_MASTER_FOLDER_ID;
 if(typeof folderId!=='string'||!folderId.trim())throw Error('MISSING_CLOUD_MASTER_FOLDER_ID');
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(slot))throw Error('INVALID_CLOUD_SLOT');
 const {accessToken}=await refreshDriveToken(env,{fetchImpl});
 const journalFile=await readImmutableDriveFile({accessToken,folderId,
  name:'sace-cycle-'+slot.replaceAll(/[^A-Za-z0-9]/g,'')+'.json',fetchImpl});
 if(!journalFile)return null;
 let journal;
 try{journal=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(journalFile.bytes))}
 catch{throw Error('CLOUD_JOURNAL_INVALID_JSON')}
 if(journal.schema!=='nivel-rdgv.sace-cloud-cycle.v1'||journal.slot!==slot||
   journal.source!=='SGB/SACE'||!Array.isArray(journal.raw_evidence)||
   !validateOfficialContract(journal.contract,now).valid)
  throw Error('CLOUD_JOURNAL_INVALID_SCHEMA');
 const STATION_IDS=new Set(journal.contract.stations.map(s=>s.station_id));
 const rawByStation=new Map();
 for(const raw of journal.raw_evidence){
  if(!Number.isInteger(raw.station_id)||!STATION_IDS.has(raw.station_id)||
     rawByStation.has(raw.station_id)||typeof raw.sha256!=='string'||
     !HEX.test(raw.sha256)||!Number.isInteger(raw.http_status))
   throw Error('CLOUD_JOURNAL_RAW_REF_INVALID');
  const file=await readImmutableDriveFile({accessToken,folderId,
   name:'sace-raw-'+raw.sha256+'.dwr',fetchImpl});
  if(!file||file.id!==raw.drive_file_id||file.sha256!==raw.sha256)
   throw Error('CLOUD_JOURNAL_RAW_REF_MISMATCH');
  rawByStation.set(raw.station_id,{bytes:file.bytes,httpStatus:raw.http_status});
 }
 for(const row of journal.contract.stations){
  const validity=validateOfficialRecord(row,now);
  if(!validity.valid)throw Error('CLOUD_JOURNAL_INVALID_RECORD_'+row.station_id);
  if(row.status==='published'){
   const proof=rawByStation.get(row.station_id);
   const meta=journal.raw_evidence.find(r=>r.station_id===row.station_id);
   if(!proof||proof.httpStatus!==200||row.evidence_ref!=='GDRIVE:'+meta.drive_file_id||
      await evidenceDigest(proof.bytes)!==row.evidence_sha256)
    throw Error('CLOUD_JOURNAL_PUBLISHED_PROOF_MISMATCH');
   verifiedPublished(row,proof.bytes);
  }
 }
 return {contract:journal.contract,rawByStation,master:{schema:journal.schema,slot,
  drive_file_id:journalFile.id,sha256:journalFile.sha256,
  raw_files:journal.raw_evidence.length,recovered:true}};
}
