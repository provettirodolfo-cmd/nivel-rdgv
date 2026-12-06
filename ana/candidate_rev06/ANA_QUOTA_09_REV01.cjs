'use strict';
// Silent quota provider: no CDP, browser, OAuth UI or repeated remote query.
// Local committed bytes are deducted from the last valid observation.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const lot=path.join(root,'originais','BANCO_MESTRE_ANA','lotes','ANA-09');
const prior=path.join(root,'originais','BANCO_MESTRE_ANA','lotes','ANA-08','ACEITE_MATERIAL_ANA08_REV01.json');
const local=path.join(process.env.LOCALAPPDATA,'Rizoma','ana-quota-cache');
const cache=path.join(local,'ANA09-quota.json');
function size(dir){let n=0;if(!fs.existsSync(dir))return n;for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())n+=size(p);else if(e.isFile())n+=fs.statSync(p).size;}return n;}
const now=Date.now(),used=size(lot),budget=100e9,reserve=10e9;
function emit(o){const delta=Math.max(0,used-o.committed_bytes_at_observation);const available=Math.floor(o.available_at_observation-delta);if(!(available>reserve&&used<budget))throw Error('CAPACITY_LIMIT');console.log(JSON.stringify({...o,available_conservative_bytes:available,committed_bytes:used,remaining_project_budget_bytes:budget-used,checked_at:new Date().toISOString(),reused_observation:o.reused_observation!==false}));}
function api(){
 const py=path.join(process.env.LOCALAPPDATA,'Rizoma','oauth-drive-file-venv','Scripts','python.exe');
 const adc=path.join(process.env.APPDATA,'gcloud','application_default_credentials.json');
 const code="import json,os,google.auth\nfrom google.auth.transport.requests import AuthorizedSession\nc,_=google.auth.load_credentials_from_file(os.environ['GOOGLE_APPLICATION_CREDENTIALS'])\nr=AuthorizedSession(c).get('https://www.googleapis.com/drive/v3/about',params={'fields':'storageQuota(limit,usage)'},timeout=12)\nr.raise_for_status()\nq=r.json()['storageQuota']; print(json.dumps({'limit':int(q['limit']),'usage':int(q['usage'])}))";
 const r=cp.spawnSync(py,['-B','-c',code],{encoding:'utf8',windowsHide:true,timeout:25000,env:{...process.env,GOOGLE_APPLICATION_CREDENTIALS:adc}});
 if(r.status!==0)throw Error('DRIVE_API_NOT_AVAILABLE');
 const q=JSON.parse(r.stdout);if(!Number.isSafeInteger(q.limit)||!Number.isSafeInteger(q.usage)||q.limit<=q.usage)throw Error('QUOTA_INVALID');
 return {observed_at:new Date().toISOString(),source:'Google Drive API about.get storageQuota',available_at_observation:q.limit-q.usage,committed_bytes_at_observation:used,reused_observation:false};
}
try {
 let o;try{o=JSON.parse(fs.readFileSync(cache,'utf8'));}catch{}
 if(o&&Number.isFinite(o.available_at_observation)&&Number.isFinite(o.committed_bytes_at_observation)&&now-Date.parse(o.observed_at)<86400000&&used-o.committed_bytes_at_observation<10e9&&o.available_at_observation-Math.max(0,used-o.committed_bytes_at_observation)>budget-used+reserve&&!process.argv.includes('--refresh-api')){emit({...o,reused_observation:true});}
 else {
  if(!o&&!process.argv.includes('--refresh-api')){
   const a=JSON.parse(fs.readFileSync(prior,'utf8'));const q=a.capacity;
   if(a.activity!=='ANA-08'||!String(a.result).startsWith('PASS_MATERIAL')||q.proposed_cloud_incremental_ceiling_bytes!==budget||q.cloud_available_approx_bytes<budget+reserve+10e9)throw Error('PRIOR_CAPACITY_NOT_SUFFICIENT');
   o={observed_at:'2026-12-01T10:13:00-03:00',source:'ANA-08 accepted capacity evidence; approximate observation time; rounded display; 10 GB rounding reserve',available_at_observation:q.cloud_available_approx_bytes-10e9,committed_bytes_at_observation:0,reused_observation:true};
   if(now-Date.parse(o.observed_at)>=86400000||used>=10e9)o=api();
  }else{o=api();}
  fs.mkdirSync(local,{recursive:true});fs.writeFileSync(cache,JSON.stringify(o));emit(o);
 }
}catch(e){console.error('QUOTA_NOT_VERIFIED: '+(e.message==='DRIVE_API_NOT_AVAILABLE'?'silent API unavailable; no browser fallback':e.message));process.exitCode=1;}
