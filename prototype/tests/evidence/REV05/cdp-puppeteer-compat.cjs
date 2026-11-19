'use strict';
/* Adaptador transitorio para suites antigas: Edge real conectado via CDP,
 * sem Playwright CLI, sem download, executado apenas com HTTP local. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const net=require('node:net'),http=require('node:http');
const {spawn}=require('node:child_process');
const {chromium}=require('C:/Users/prove/AppData/Roaming/npm/node_modules/@playwright/mcp/node_modules/playwright-core');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function freePort(){
 const s=net.createServer();
 await new Promise(ok=>s.listen(0,'127.0.0.1',ok));
 const port=s.address().port;await new Promise(ok=>s.close(ok));return port;
}
async function ready(port){
 for(let i=0;i<100;i++){
  const ok=await new Promise(resolve=>{
   const req=http.get('http://127.0.0.1:'+port+'/json/version',res=>{
    res.resume();resolve(res.statusCode===200);
   });req.on('error',()=>resolve(false));req.setTimeout(500,()=>{req.destroy();resolve(false)});
  });
  if(ok)return;await sleep(100);
 }
 throw Error('CDP local nao iniciou');
}
function wrap(page,context){
 return new Proxy(page,{get(obj,key){
  if(key==='setViewport')return opts=>page.setViewportSize({width:opts.width,height:opts.height});
  if(key==='createCDPSession')return ()=>context.newCDPSession(page);
  if(key==='waitForFunction')return (predicate,opts={})=>page.waitForFunction(predicate,undefined,opts);
  if(key==='goto')return (url,opts={})=>page.goto(url,{...opts,waitUntil:
   opts.waitUntil==='networkidle0'?'networkidle':opts.waitUntil});
  if(key==='reload')return (opts={})=>page.reload({...opts,waitUntil:
   opts.waitUntil==='networkidle0'?'networkidle':opts.waitUntil});
  const v=page[key];return typeof v==='function'?v.bind(page):v;
 }});
}
module.exports={launch:async(options={})=>{
 const userData=await fs.promises.mkdtemp(path.join(os.tmpdir(),'rdgv-rev05-edge-cdp-'));
 const port=await freePort();
 const proc=spawn(options.executablePath||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+userData,
   '--no-first-run','--no-default-browser-check','--disable-background-networking',
   '--disable-extensions',...(options.args||[])],{stdio:'ignore',windowsHide:true});
 try{
  await ready(port);
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
  const context=browser.contexts()[0];
  return {newPage:async()=>wrap(await context.newPage(),context),
   close:async()=>{
    await Promise.race([browser.close().catch(()=>{}),sleep(2000)]);
    if(proc.exitCode===null){
     await Promise.race([new Promise(ok=>{
      const killer=spawn('taskkill',['/PID',String(proc.pid),'/T','/F'],
       {stdio:'ignore',windowsHide:true});
      killer.once('exit',ok);killer.once('error',ok);
     }),sleep(3000)]);
    }
    await fs.promises.rm(userData,{recursive:true,force:true,maxRetries:2}).catch(()=>{});
   }};
 }catch(err){
  if(proc.exitCode===null)proc.kill();
  await fs.promises.rm(userData,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  throw err;
 }
}};
