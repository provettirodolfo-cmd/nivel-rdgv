// NIVEL RDGV P2: cloud-only transport layer. No credentials in repo or URLs.
// A refresh-token OAuth grant requires prior user consent for the existing Drive folder.
// The production cron remains on D1 until an authenticated integration passes.
const TOKEN_ENDPOINT='https://oauth2.googleapis.com/token';
const DRIVE_BASE='https://www.googleapis.com/drive/v3/files';
const UPLOAD_BASE='https://www.googleapis.com/upload/drive/v3/files';
const digest=async bytes=>{
 const sum=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(sum),v=>v.toString(16).padStart(2,'0')).join('');
};
const required=(env,n)=>{const v=env?.[n];if(typeof v!=='string'||!v.trim())throw Error('MISSING_CLOUD_SECRET_'+n);return v};
const asBytes=value=>typeof value==='string'?new TextEncoder().encode(value):value instanceof Uint8Array?value:new Uint8Array(value);
async function parseJson(r,code){
 if(!r.ok)throw Error(code+'_HTTP_'+r.status);
 try{return await r.json()}catch{throw Error(code+'_INVALID_JSON')}
}
export async function refreshDriveToken(env,{fetchImpl=fetch}={}){
 const params=new URLSearchParams({grant_type:'refresh_token',
  client_id:required(env,'GDRIVE_OAUTH_CLIENT_ID'),
  client_secret:required(env,'GDRIVE_OAUTH_CLIENT_SECRET'),
  refresh_token:required(env,'GDRIVE_OAUTH_REFRESH_TOKEN')});
 const res=await fetchImpl(TOKEN_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:params.toString(),signal:AbortSignal.timeout(12000)});
 const data=await parseJson(res,'OAUTH_REFRESH');
 if(typeof data.access_token!=='string'||!data.access_token||data.token_type?.toLowerCase()!=='bearer')
  throw Error('OAUTH_UNEXPECTED_TOKEN_RESPONSE');
 return {accessToken:data.access_token,expiresIn:data.expires_in};
}
async function driveFetch(path,{accessToken,fetchImpl=fetch,method='GET',body,headers={},upload=false}={}){
 const url=(upload?UPLOAD_BASE:DRIVE_BASE)+path;
 const response=await fetchImpl(url,{method,headers:{Authorization:'Bearer '+accessToken,...headers},
  ...(body===undefined?{}:{body}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('DRIVE_'+method+'_HTTP_'+response.status);
 return response;
}
const safeName=name=>{
 if(typeof name!=='string'||name.length>180||!/^[A-Za-z0-9_.-]+$/.test(name)||name==='.'||name==='..')
  throw Error('INVALID_DRIVE_FILENAME');
 return name;
};
const safeId=id=>{
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{10,120}$/.test(id))throw Error('INVALID_DRIVE_FOLDER_ID');
 return id;
};
// Read only a unique file within the authenticated master folder, proving the SHA
// against both Drive metadata and actual bytes before returning anything.
export async function readImmutableDriveFile({accessToken,folderId,name,fetchImpl=fetch}){
 safeId(folderId);safeName(name);
 const query=new URLSearchParams({q:"'"+folderId+"' in parents and name = '"+name+"' and trashed = false",
  fields:'nextPageToken,files(id,name,appProperties,size)',pageSize:'20'});
 const listed=await parseJson(await driveFetch('?'+query.toString(),{accessToken,fetchImpl}),'DRIVE_LIST');
 if(listed.nextPageToken||!Array.isArray(listed.files)||listed.files.length>1)
  throw Error('AMBIGUOUS_DRIVE_FILE_NAME');
 if(listed.files.length===0)return null;
 const file=listed.files[0],sha256=file.appProperties?.sha256;
 if(file.name!==name||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)||
    !Number.isSafeInteger(Number(file.size))||Number(file.size)<1||Number(file.size)>4800000)
  throw Error('DRIVE_FILE_METADATA_INVALID');
 const bytes=new Uint8Array(await (await driveFetch('/'+encodeURIComponent(file.id)+'?alt=media',
  {accessToken,fetchImpl})).arrayBuffer());
 if(bytes.length!==Number(file.size)||await digest(bytes)!==sha256)
  throw Error('DRIVE_FILE_CONTENT_HASH_MISMATCH');
 return {id:file.id,name,sha256,bytes};
}
export async function putImmutableDriveFile({accessToken,folderId,name,body,fetchImpl=fetch}){
 safeId(folderId);safeName(name);
 const bytes=asBytes(body);
 if(bytes.byteLength===0||bytes.byteLength>4_800_000)throw Error('DRIVE_PARTITION_SIZE_UNSUPPORTED');
 const sha256=await digest(bytes);
 const escapedName=name.replaceAll("'","\\'");
 const query=new URLSearchParams({q:"'"+folderId+"' in parents and name = '"+escapedName+"' and trashed = false",
  fields:'nextPageToken,files(id,name,appProperties,size)',pageSize:'20'});
 const list=await parseJson(await driveFetch('?'+query.toString(),{accessToken,fetchImpl}),'DRIVE_LIST');
 const existing=list.files??[];
 if(list.nextPageToken||existing.length>1)throw Error('AMBIGUOUS_DRIVE_FILE_NAME');
 if(existing.length===1){
  if(existing[0].appProperties?.sha256!==sha256||Number(existing[0].size)!==bytes.length)
   throw Error('EXISTING_DRIVE_FILE_CONFLICT');
  const content=new Uint8Array(await (await driveFetch('/'+encodeURIComponent(existing[0].id)+'?alt=media',{accessToken,fetchImpl})).arrayBuffer());
  if(await digest(content)!==sha256)throw Error('EXISTING_DRIVE_CONTENT_MISMATCH');
  return {reused:true,id:existing[0].id,sha256,bytes:bytes.length};
 }
 const boundary='rdgv_'+crypto.randomUUID().replaceAll('-','');
 const meta=JSON.stringify({name,parents:[folderId],mimeType:'application/octet-stream',appProperties:{sha256,project:'nivel-rdgv'}});
 const pre=new TextEncoder().encode('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n');
 const post=new TextEncoder().encode('\r\n--'+boundary+'--\r\n');
 const payload=new Uint8Array(pre.length+bytes.length+post.length);payload.set(pre);payload.set(bytes,pre.length);payload.set(post,pre.length+bytes.length);
 const created=await parseJson(await driveFetch('?uploadType=multipart&fields=id,name,appProperties,size',{
  accessToken,fetchImpl,upload:true,method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload}),'DRIVE_CREATE');
 if(!created.id||created.name!==name||created.appProperties?.sha256!==sha256)throw Error('DRIVE_CREATE_READBACK_METADATA_FAILED');
 const confirm=new Uint8Array(await (await driveFetch('/'+encodeURIComponent(created.id)+'?alt=media',{accessToken,fetchImpl})).arrayBuffer());
 if(confirm.length!==bytes.length||await digest(confirm)!==sha256)throw Error('DRIVE_CREATE_CONTENT_READBACK_FAILED');
 return {reused:false,id:created.id,sha256,bytes:bytes.length};
}
