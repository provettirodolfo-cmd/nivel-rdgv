import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {refreshDriveToken,putImmutableDriveFile} from './drive-cloud-transport.mjs';
const parent='1MX5kGFBB0O7SrThWVT0IgTdhrQAlakbh';
const name='delta_20261120.jsonl';
const raw='{"station":50,"level_cm":227}\n';
const sha=createHash('sha256').update(raw).digest('hex');
const response=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}});
test('OAuth refresh uses token POST body and never puts credential in URL',async()=>{
 const secret={GDRIVE_OAUTH_CLIENT_ID:'client-example',GDRIVE_OAUTH_CLIENT_SECRET:'private-secret',
  GDRIVE_OAUTH_REFRESH_TOKEN:'refresh-secret'};
 let hits=0;
 const fetchImpl=async(url,req)=>{
  hits++;
  assert.equal(url,'https://oauth2.googleapis.com/token');
  assert.equal(req.method,'POST');
  assert.equal(req.headers['Content-Type'],'application/x-www-form-urlencoded');
  const body=new URLSearchParams(req.body);
  assert.equal(body.get('grant_type'),'refresh_token');
  assert.equal(body.get('refresh_token'),'refresh-secret');
  return response({access_token:'temporary-token',expires_in:3600,token_type:'Bearer'});
 };
 assert.deepEqual(await refreshDriveToken(secret,{fetchImpl}),{accessToken:'temporary-token',expiresIn:3600});
 assert.equal(hits,1);
 await assert.rejects(refreshDriveToken({}, {fetchImpl}),/MISSING_CLOUD_SECRET/);
});
test('Drive uploads one immutable JSONL part, verifies content, replays without new upload',async()=>{
 let state=null,uploads=0,reads=0;
 const fetchImpl=async(url,req)=>{
  assert.equal(req.headers.Authorization,'Bearer temporary-token');
  const u=new URL(url);
  if(req.method==='GET'&&u.pathname==='/drive/v3/files'){
   assert.match(u.searchParams.get('q'),/in parents/);
   assert.equal(u.searchParams.get('pageSize'),'20');
   return response({files:state?[{id:state.id,name,appProperties:{sha256:sha},size:String(Buffer.byteLength(raw))}]:[]});
  }
  if(req.method==='POST'&&u.pathname==='/upload/drive/v3/files'){
   uploads++;
   assert.match(req.headers['Content-Type'],/^multipart\/related/);
   const body=new TextDecoder().decode(req.body);
   assert.match(body,/delta_20261120\.jsonl/);
   assert.match(body,/level_cm/);
   state={id:'file12345678'};
   return response({id:state.id,name,appProperties:{sha256:sha},size:String(Buffer.byteLength(raw))});
  }
  if(req.method==='GET'&&u.searchParams.get('alt')==='media'){
   reads++;
   assert.equal(u.pathname,'/drive/v3/files/file12345678');
   return new Response(raw);
  }
  throw Error('UNEXPECTED_REQUEST '+url);
 };
 const options={accessToken:'temporary-token',folderId:parent,name,body:raw,fetchImpl};
 const first=await putImmutableDriveFile(options);
 assert.equal(first.reused,false);assert.equal(first.sha256,sha);assert.equal(first.bytes,Buffer.byteLength(raw));
 const second=await putImmutableDriveFile(options);
 assert.equal(second.reused,true);
 assert.equal(uploads,1);
 assert.equal(reads,2);
});
test('Drive immutable name collision fails closed and never overwrites existing content',async()=>{
 let uploads=0;
 const fetchImpl=async(url,req)=>{
  if(req.method==='POST')uploads++;
  return response({files:[{id:'file12345678',name,appProperties:{sha256:'wrong'},size:'123'}]});
 };
 await assert.rejects(putImmutableDriveFile({accessToken:'t',folderId:parent,name,body:raw,fetchImpl}),/EXISTING_DRIVE_FILE_CONFLICT/);
 assert.equal(uploads,0);
});
