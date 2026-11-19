/* MVP01: API de leitura e opt-in. Produção bloqueada até homologação G1 e credenciais. */
import { EMPTY_SNAPSHOT, validateOfficialSnapshot, visibleSnapshot } from './published-reading.mjs';
import { stationPayload, STATIONS } from './stations.mjs';
import {publicSaceStations,publicSaceSnapshot,publicSaceHistory} from './sace-public.mjs';
import {runSaceCycle} from './sace-cycle.mjs';
const STATION = '56850000';
const SLOT_MS = 15 * 60 * 1000;
const MAX_ACTIVE = 2; // Brevo Free 300/dia: 2 * 96 = 192 boletins/dia.
// Fallback legado apenas sem migração, nunca após falha do banco novo.
const legacyOnly = async (e,DB) => {
  const msg=String(e?.message??e);
  if(!/no such table:\s*sace_station_(?:published|checks)\b/i.test(msg))return false;
  try{
    const schema=await DB.prepare(
      "SELECT name FROM sqlite_master WHERE name IN ('sace_station_published','sace_station_checks')"
    ).all();
    return Array.isArray(schema?.results)&&schema.results.length===0;
  }catch{return false}
};
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const HEADERS = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const enc = new TextEncoder();
const response = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8'}});
const bytesToHex = bytes => Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');
const getRandom = size => crypto.getRandomValues(new Uint8Array(size));
const toBytes = b64 => Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
const cleanEmail = email => typeof email==='string' ? email.trim().toLowerCase() : '';
const validEnv = env => env?.DB && env?.SUBSCRIBER_PEPPER && env?.EMAIL_AES_KEY && env?.BREVO_API_KEY && env?.EMAIL_FROM && env?.PUBLIC_URL;
const safePublicUrl = value => {try{const u=new URL(value);return u.protocol==='https:'&& !u.username&&!u.password&&!u.search&&!u.hash?u.origin:null;}catch{return null}};
const nowIso = () => new Date().toISOString();
const token = () => bytesToHex(getRandom(32));

async function hmac(text,secret){
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(text))));
}
async function aesKey(secret){
  const raw=toBytes(secret);
  if(raw.length!==32)throw Error('EMAIL_AES_KEY must be 32 bytes in base64');
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
async function encryptEmail(email,secret){
  const iv=getRandom(12),key=await aesKey(secret);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(email)));
  return {iv:bytesToHex(iv),cipher:bytesToHex(ct)};
}
async function decryptEmail(row,secret){
  const fromHex=s=>Uint8Array.from(s.match(/.{2}/g),x=>parseInt(x,16));
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:fromHex(row.iv)},await aesKey(secret),fromHex(row.cipher));
  return new TextDecoder().decode(pt);
}
function usable(data,clock=Date.now()) {return validateOfficialSnapshot(data,clock).valid;}
export async function publicSnapshot(env,clock=Date.now()){
  if(!env?.DB)return EMPTY_SNAPSHOT;
  try {const sace=await publicSaceSnapshot(env,clock);if(sace.configured)return sace.snapshot;}
  catch(e){if(!await legacyOnly(e,env.DB))return EMPTY_SNAPSHOT;}
  try{
    const row=await env.DB.prepare('SELECT payload FROM public_snapshots WHERE id=1').first();
    if(!row)return EMPTY_SNAPSHOT;
    return visibleSnapshot(JSON.parse(row.payload),clock);
  }catch{return EMPTY_SNAPSHOT}
}
function bulletinHtml(data,unsub,site){
  const reading=validateOfficialSnapshot(data,Date.now()).reading;
  const level=(reading.level_cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
  const at=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(reading.observed_at));
  return '<div style="font-family:Arial,sans-serif;max-width:550px;padding:24px;color:#173348">'+
    '<h1 style="font-size:22px">Rio Doce em Governador Valadares</h1>'+
    '<p style="font-size:42px;font-weight:bold">'+level+'</p>'+
    '<p>Última medição validada: '+at+' (horário de Brasília).</p>'+
    '<p>Fonte: ANA / SGB. Estação 56850000. Dado observado, não é previsão.</p>'+
    '<p><a href="'+site+'">Abrir dashboard</a></p>'+
    '<p style="font-size:12px">Informação comunitária. Não substitui Defesa Civil ou comunicados oficiais.</p>'+
    '<p style="font-size:12px"><a href="'+unsub+'">Cancelar recebimento</a></p></div>';
}
async function sendEmail(env,email,subject,html,extra={}){
  const payload={sender:{name:'Rio Doce GV',email:env.EMAIL_FROM},to:[{email}],subject,htmlContent:html,...extra};
  const sent=await fetch('https://api.brevo.com/v3/smtp/email',{
    method:'POST',headers:{'api-key':env.BREVO_API_KEY,'Content-Type':'application/json','accept':'application/json'},
    body:JSON.stringify(payload)
  });
  if(sent.status!==201)throw Error('Provider did not confirm acceptance (HTTP '+sent.status+')');
}
function sameOrigin(request){
  const origin=request.headers.get('Origin');
  return origin===new URL(request.url).origin;
}
async function parsePost(request,expected){
  if(!sameOrigin(request))return null;
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return null;
  const size=Number(request.headers.get('Content-Length')||0);
  if(size>2048)return null;
  try{
    const text=await request.text();
    if(text.length>2048)return null;
    const value=JSON.parse(text);
    return value && typeof value==='object' && Object.hasOwn(value,expected)?value:null;
  }catch{return null}
}
async function subscribe(request,env){
  if(env.SUBSCRIPTIONS_ENABLED!=='true'||!validEnv(env)||!safePublicUrl(env.PUBLIC_URL))
    return response({message:'Inscrições ainda não ativadas.'},503);
  const data=await parsePost(request,'email');
  const email=cleanEmail(data?.email);
  if(email.length>254||!EMAIL_RE.test(email))return response({message:'Informe um e-mail válido.'},400);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  const ipHash=await hmac(ip,env.SUBSCRIBER_PEPPER);
  const hour=new Date().toISOString().slice(0,13);
  await env.DB.prepare('INSERT INTO mvp_rate(ip_hash,hour,attempts) VALUES (?,?,1) ON CONFLICT(ip_hash,hour) DO UPDATE SET attempts=attempts+1').bind(ipHash,hour).run();
  const limit=await env.DB.prepare('SELECT attempts FROM mvp_rate WHERE ip_hash=? AND hour=?').bind(ipHash,hour).first();
  if(limit.attempts>5)return response({message:'Limite de tentativas atingido. Tente mais tarde.'},429);
  const id=await hmac(email,env.SUBSCRIBER_PEPPER);
  const existing=await env.DB.prepare('SELECT status,verify_expires FROM mvp_subscribers WHERE id=?').bind(id).first();
  if(existing?.status==='active'||existing?.status==='waitlist'||(existing?.status==='pending' && Date.parse(existing.verify_expires)>Date.now()))
    return response({message:'Se o cadastro estiver disponível, enviaremos as instruções para seu e-mail.'},202);
  const count=await env.DB.prepare("SELECT count(*) AS n FROM mvp_subscribers WHERE status='pending'").first();
  if(count.n>=100)return response({message:'Cadastros temporariamente limitados. Tente mais tarde.'},503);
  const encrypted=await encryptEmail(email,env.EMAIL_AES_KEY);
  const verification=token(),cancel=await hmac('unsubscribe:'+id,env.SUBSCRIBER_PEPPER),expires=new Date(Date.now()+24*3600_000).toISOString();
  const verifyHash=await hmac(verification,env.SUBSCRIBER_PEPPER),unsubHash=await hmac(cancel,env.SUBSCRIBER_PEPPER);
  await env.DB.prepare('INSERT INTO mvp_subscribers (id,cipher,iv,status,verify_hash,verify_expires,unsubscribe_hash,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET cipher=excluded.cipher,iv=excluded.iv,status=excluded.status,verify_hash=excluded.verify_hash,verify_expires=excluded.verify_expires,unsubscribe_hash=excluded.unsubscribe_hash')
    .bind(id,encrypted.cipher,encrypted.iv,'pending',verifyHash,expires,unsubHash,nowIso()).run();
  const base=safePublicUrl(env.PUBLIC_URL);
  try{
    await sendEmail(env,email,'Confirme o boletim Rio Doce GV','<p>Você pediu boletins do Rio Doce GV a cada 15 minutos.</p><p><a href="'+base+'/?verify='+verification+'">Confirmar meu e-mail</a></p><p>Se você não solicitou, ignore. O link expira em 24 horas.</p>');
  }catch{
    await env.DB.prepare('UPDATE mvp_subscribers SET verify_expires=? WHERE id=? AND status=?').bind(nowIso(),id,'pending').run();
    return response({message:'Não foi possível enviar a confirmação. Tente novamente mais tarde.'},503);
  }
  return response({message:'Confira seu e-mail e confirme a inscrição. O recebimento depende da capacidade disponível.'},202);
}
async function confirm(request,env){
  if(!validEnv(env))return response({message:'Confirmação indisponível.'},503);
  const body=await parsePost(request,'token');
  if(typeof body?.token!=='string'||! /^[0-9a-f]{64}$/.test(body.token))return response({message:'Link inválido.'},400);
  const digest=await hmac(body.token,env.SUBSCRIBER_PEPPER);
  const row=await env.DB.prepare("SELECT id,verify_expires FROM mvp_subscribers WHERE verify_hash=? AND status='pending'").bind(digest).first();
  if(!row||Date.parse(row.verify_expires)<=Date.now())return response({message:'Link inválido ou vencido.'},400);
  const updated=await env.DB.prepare("UPDATE mvp_subscribers SET status='active',verified_at=?,verify_hash=NULL WHERE id=? AND status='pending' AND (SELECT count(*) FROM mvp_subscribers WHERE status='active')<?")
    .bind(nowIso(),row.id,MAX_ACTIVE).run();
  if(updated.meta.changes===1)return response({message:'Inscrição confirmada! Você receberá o boletim enquanto houver medição validada.'});
  await env.DB.prepare("UPDATE mvp_subscribers SET status='waitlist',verified_at=?,verify_hash=NULL WHERE id=? AND status='pending'")
    .bind(nowIso(),row.id).run();
  return response({message:'E-mail confirmado. Você entrou na lista de espera gratuita; ainda não receberá boletins.'});
}
async function unsubscribe(request,env){
  if(!validEnv(env))return response({message:'Cancelamento indisponível.'},503);
  const body=await parsePost(request,'token');
  if(typeof body?.token!=='string'||! /^[0-9a-f]{64}$/.test(body.token))return response({message:'Link inválido.'},400);
  const digest=await hmac(body.token,env.SUBSCRIBER_PEPPER);
  await env.DB.prepare("UPDATE mvp_subscribers SET status='unsubscribed',unsubscribed_at=? WHERE unsubscribe_hash=?").bind(nowIso(),digest).run();
  return response({message:'Solicitação de cancelamento processada. Seu endereço não receberá novos boletins.'});
}
export async function sendCycle(env,at=Date.now()){
  if(env.DELIVERY_ENABLED!=='true'||!validEnv(env)||!safePublicUrl(env.PUBLIC_URL))return {status:'HOLD',sent:0};
  const data=await publicSnapshot(env,at);
  if(!usable(data,at))return {status:'STALE_OR_UNVERIFIED',sent:0};
  const slot=new Date(Math.floor(at/SLOT_MS)*SLOT_MS).toISOString();
  const recipients=await env.DB.prepare("SELECT id,cipher,iv,unsubscribe_hash FROM mvp_subscribers WHERE status='active' ORDER BY created_at LIMIT ?").bind(MAX_ACTIVE).all();
  let sent=0,uncertain=0;
  for(const row of recipients.results){
    const reserve=await env.DB.prepare("INSERT OR IGNORE INTO mvp_delivery(slot,subscriber_id,status,attempted_at) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM mvp_subscribers WHERE id=? AND status='active')").bind(slot,row.id,'UNCERTAIN',nowIso(),row.id).run();
    if(reserve.meta.changes!==1)continue;
    try{
      const email=await decryptEmail(row,env.EMAIL_AES_KEY);
      // Os tokens de cancelamento NÃO podem ser recuperados do hash. Gere um token estável protegido:
      // usamos uma assinatura HMAC determinística de id, exposta somente ao destinatário no e-mail.
      const unsubToken=await hmac('unsubscribe:'+row.id,env.SUBSCRIBER_PEPPER);
      const dest=safePublicUrl(env.PUBLIC_URL)+'/?unsubscribe='+unsubToken;
      await sendEmail(env,email,'Rio Doce GV | Boletim de 15 minutos',bulletinHtml(data,dest,safePublicUrl(env.PUBLIC_URL)));
      await env.DB.prepare("UPDATE mvp_delivery SET status='SENT',accepted_at=? WHERE slot=? AND subscriber_id=?").bind(nowIso(),slot,row.id).run();
      sent++;
    }catch{uncertain++}
  }
  return {status:'DONE',sent,uncertain};
}
export async function publicStations(env,now=Date.now()){
  if(!env?.DB)return stationPayload([],now);
  try {const sace=await publicSaceStations(env,now);if(sace.configured)return sace.payload;}
  catch(e){if(!await legacyOnly(e,env.DB))return stationPayload([],now);}
  try{
    const rows=await env.DB.prepare('SELECT station_id,level_cm,observed_at,checked_at,source,source_url,evidence_sha256 FROM official_station_levels ORDER BY observed_at DESC LIMIT 120').all();
    return stationPayload(rows.results,now);
  }catch{return stationPayload([],now)}
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/api/stations'){
      if(!['GET','HEAD'].includes(request.method))return response({message:'Método não permitido.'},405);
      const payload=await publicStations(env);
      return request.method==='HEAD'?new Response(null,{headers:{...HEADERS,'Content-Type':'application/json'}}):response(payload);
    }
    if(url.pathname==='/api/snapshot'){
      if(!['GET','HEAD'].includes(request.method))return response({message:'Método não permitido.'},405);
      const payload=await publicSnapshot(env);
      return request.method==='HEAD'?new Response(null,{headers:{...HEADERS,'Content-Type':'application/json'}}):response(payload);
    }
    if(url.pathname==='/api/history'){
      if(request.method!=='GET')return response({message:'Método não permitido.'},405);
      const hoursRaw=url.searchParams.get('hours')??'24';
      if(!['24','48','168','720'].includes(hoursRaw))
        return response({message:'Janela permitida: 24, 48, 168 ou 720 horas.'},400);
      try{return response(await publicSaceHistory(env,Number(hoursRaw)));}
      catch{return response({message:'Histórico temporariamente indisponível.'},503);}
    }
    if(url.pathname==='/api/subscribe'&&request.method==='POST')return subscribe(request,env);
    if(url.pathname==='/api/confirm'&&request.method==='POST')return confirm(request,env);
    if(url.pathname==='/api/unsubscribe'&&request.method==='POST')return unsubscribe(request,env);
    if(url.pathname.startsWith('/api/'))return response({message:'Rota não encontrada.'},404);
    return env.ASSETS ? env.ASSETS.fetch(request) : response({message:'Site não configurado.'},404);
  },
  async scheduled(event,env,ctx){
    ctx.waitUntil(Promise.all([
      runSaceCycle(env,{slotTime:event.scheduledTime}),
      sendCycle(env,event.scheduledTime)
    ]));
  }
};