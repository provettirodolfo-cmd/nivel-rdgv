/* P0: teste real Edge por protocolo CDP nativo; sem Playwright CLI, sem produção. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');const {pathToFileURL}=require('node:url');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const root=__dirname;
const file=process.env.P0_OFFLINE_FILE||path.join(root,'.p0-artifacts','NIVEL_RDGV_P0_MOCKUP_REV03.html');
const out=process.env.P0_SCREENSHOT_DIR||path.join(root,'.p0-artifacts','captures');
const edge=process.env.P0_EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
async function waitFor(fn,ms=15000){const start=Date.now();while(Date.now()-start<ms){try{const v=await fn();if(v)return v}catch{}await pause(200)}throw Error('Timeout aguardando navegador ou DOM');}
class CDP {
 constructor(url){this.id=0;this.waiting=new Map();this.events=[];this.ws=new WebSocket(url);this.ready=new Promise((ok,no)=>{this.ws.onopen=ok;this.ws.onerror=no});this.ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id){const w=this.waiting.get(msg.id);if(w){this.waiting.delete(msg.id);msg.error?w.reject(Error(msg.error.message)):w.resolve(msg.result)}}else if(msg.method)this.events.push(msg)};}
 async send(method,params={}){await this.ready;const id=++this.id;return new Promise((resolve,reject)=>{this.waiting.set(id,{resolve,reject});this.ws.send(JSON.stringify({id,method,params}))})}
 close(){this.ws.close()}
}
(async()=>{
 assert.ok(fs.existsSync(file),'Arquivo offline não existe: '+file);assert.ok(fs.existsSync(edge),'Edge não encontrado');
 fs.mkdirSync(out,{recursive:true});
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'rdgv-p0-cdp-'));
 const child=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 let browser;
 try{
  const portData=await waitFor(()=>{const p=path.join(profile,'DevToolsActivePort');return fs.existsSync(p)?fs.readFileSync(p,'utf8'):null},20000);
  const port=Number(portData.split(/\r?\n/)[0]);
  const list=await waitFor(async()=>{const r=await fetch('http://127.0.0.1:'+port+'/json');return r.ok?await r.json():null});
  const target=list.find(x=>x.type==='page');assert.ok(target,'Nenhuma guia Edge disponível');
  browser=new CDP(target.webSocketDebuggerUrl);await browser.ready;
  await browser.send('Page.enable');await browser.send('Runtime.enable');await browser.send('Network.enable');
  const captures=[];
  for(const [mode,width,height] of [['desktop',1440,900],['mobile',390,844]]){
   browser.events.length=0;
   await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:mode==='mobile'});
   await browser.send('Emulation.setTouchEmulationEnabled',{enabled:mode==='mobile',maxTouchPoints:1});
   await browser.send('Page.navigate',{url:pathToFileURL(file).href});
   const expr=`(()=>{const E=id=>document.getElementById(id),R=id=>{const r=E(id).getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,top:r.top}};return {ready:document.readyState,innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyScrollWidth:document.body.scrollWidth,level:E('current-level')?.textContent,cprm:E('reference-cprm-level')?.textContent,saae:E('reference-saae-level')?.textContent,historyHidden:document.querySelector('.history')?.hidden,mapShown:document.querySelector('.p0-river-svg')?.getBoundingClientRect().height>0,stations:document.querySelectorAll('[data-station-id]').length,stationReadings:[...document.querySelectorAll('[data-level-for]')].map(x=>x.textContent),hero:R('current-level'),saaeBox:R('reference-saae-level'),preview:document.querySelector('.p0-history')?.getBoundingClientRect().height>0,errors:window.__P0_ERRORS||[]}})()`;
   const state=await waitFor(async()=>{
    const r=await browser.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});
    const v=r.result?.value;return v?.level?.endsWith(' m')&&v.stationReadings.some(x=>x.endsWith(' m'))?v:null;
   },15000);
   assert.ok(state.scrollWidth<=width+1,mode+' overflow horizontal '+state.scrollWidth+' > '+width);
   assert.ok(state.bodyScrollWidth<=width+1,mode+' body overflow '+state.bodyScrollWidth);
   assert.equal(state.level,state.cprm);
   assert.ok(state.hero.right<state.saaeBox.left,mode+' CPRM e SAAE devem ficar lado a lado');
   assert.ok(state.saaeBox.right<=width+1,mode+' SAAE fora da viewport');
   assert.equal(state.historyHidden,true,'P1 não pode ser habilitado em P0');
   assert.equal(state.stations,8,'Exatamente oito estações');
   assert.equal(state.stationReadings.length,8);
   assert.ok(state.mapShown&&state.preview,'Mapa e histórico visual devem existir');
   assert.equal(browser.events.filter(e=>e.method==='Runtime.exceptionThrown').length,0,'Exceção JS no navegador');
   const screen=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,fromSurface:true});
   const dest=path.join(out,'p0-'+mode+'.png');fs.writeFileSync(dest,Buffer.from(screen.data,'base64'));
   const external=browser.events.filter(e=>e.method==='Network.requestWillBeSent'&&/^https?:/i.test(e.params.request.url)).map(e=>e.params.request.url);
   assert.equal(external.length,0,'Prévia offline fez requisição externa: '+external);
   const toggle=await browser.send('Runtime.evaluate',{expression:"(()=>{document.querySelector('[data-p0-hours=\"48\"]').click();return {pressed:document.querySelector('[data-p0-hours=\"48\"]').getAttribute('aria-pressed'),message:document.getElementById('history-preview-info').textContent}})()",returnByValue:true});
   assert.equal(toggle.result.value.pressed,'true','Filtro visual 48h');
   assert.ok(toggle.result.value.message.includes('48 h'),'Filtro visual atualiza mensagem');
   await browser.send('Runtime.evaluate',{expression:"document.querySelector('[data-p0-hours=\"24\"]').click()"});
   const invalid=await browser.send('Runtime.evaluate',{expression:"(()=>{window.__P0_FETCH_BACKUP=window.fetch;window.fetch=()=>Promise.resolve(new Response('Indisponível',{status:503}));document.getElementById('refresh').click();return true})()",returnByValue:true});
   const unavailable=await waitFor(async()=>{const r=await browser.send('Runtime.evaluate',{expression:"({level:document.getElementById('current-level').textContent,status:document.getElementById('status-pill').textContent,saae:document.getElementById('reference-saae-level').textContent})",returnByValue:true});return r.result?.value?.level==='Nível indisponível'?r.result.value:null});
   assert.equal(unavailable.status,'Sem dado publicado');
   assert.equal(unavailable.saae,'Sem estimativa');
   await browser.send('Runtime.evaluate',{expression:"window.fetch=window.__P0_FETCH_BACKUP;document.getElementById('refresh').click()"});
   await waitFor(async()=>{const r=await browser.send('Runtime.evaluate',{expression:"document.getElementById('current-level').textContent",returnByValue:true});return r.result?.value?.endsWith(' m')});
   captures.push({mode,file:dest,bytes:fs.statSync(dest).size,invalidSnapshotTest:'PASS',filter48hTest:'PASS',...state});
  }
  console.log(JSON.stringify({status:'PASS',captures}));
 }finally{
  if(browser){try{await browser.send('Browser.close')}catch{}browser.close()}
  try{child.kill()}catch{}
  try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:6,retryDelay:300})}catch{}
 }
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
