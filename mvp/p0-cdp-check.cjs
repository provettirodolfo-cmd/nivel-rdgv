/* Teste real Edge via CDP nativo, sem Playwright CLI e sem alterar produção. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');const {pathToFileURL}=require('node:url');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const file=process.env.P0_OFFLINE_FILE||path.join(__dirname,'.p0-artifacts','NIVEL_RDGV_P0_INTEGRADO_REV05.html');
const out=process.env.P0_SCREENSHOT_DIR||path.join(__dirname,'.p0-artifacts','captures-rev05');
const edge=process.env.P0_EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
async function waitFor(fn,ms=15000){const start=Date.now();while(Date.now()-start<ms){try{const v=await fn();if(v)return v}catch{}await pause(150)}throw Error('Timeout Edge/DOM')}
class CDP {
 constructor(url){this.id=0;this.waiting=new Map();this.events=[];this.ws=new WebSocket(url);this.ready=new Promise((ok,no)=>{this.ws.onopen=ok;this.ws.onerror=no});this.ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const w=this.waiting.get(m.id);if(w){this.waiting.delete(m.id);m.error?w.reject(Error(m.error.message)):w.resolve(m.result)}}else if(m.method)this.events.push(m)};}
 async send(method,params={}){await this.ready;return new Promise((resolve,reject)=>{const id=++this.id;this.waiting.set(id,{resolve,reject});this.ws.send(JSON.stringify({id,method,params}))})}
 close(){this.ws.close()}
}
(async()=>{
 assert.ok(fs.existsSync(file)&&fs.existsSync(edge),'Arquivo HTML offline ou Edge não encontrado');
 fs.mkdirSync(out,{recursive:true});
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'rdgv-rev05-cdp-'));
 const child=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 let browser;
 try{
  const portData=await waitFor(()=>{const p=path.join(profile,'DevToolsActivePort');return fs.existsSync(p)?fs.readFileSync(p,'utf8'):null},20000);
  const port=Number(portData.split(/\r?\n/)[0]);
  const list=await waitFor(async()=>{const r=await fetch('http://127.0.0.1:'+port+'/json');return r.ok?await r.json():null});
  const target=list.find(x=>x.type==='page');assert.ok(target);
  browser=new CDP(target.webSocketDebuggerUrl);await browser.ready;
  await browser.send('Page.enable');await browser.send('Runtime.enable');await browser.send('Network.enable');
  async function evaluate(expression){const r=await browser.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result?.value}
  const captures=[];
  for(const [mode,width,height] of [['desktop1536',1536,864],['desktop1440',1440,900],['mobile',390,844]]){
   browser.events.length=0;
   await browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:mode==='mobile'});
   await browser.send('Emulation.setTouchEmulationEnabled',{enabled:mode==='mobile',maxTouchPoints:1});
   await browser.send('Page.navigate',{url:pathToFileURL(file).href});
   const state=await waitFor(async()=>{
    const value=await evaluate(`(()=>{const R=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}};return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,hero:document.getElementById('current-level')?.textContent,ref:document.getElementById('reference-cprm-level')?.textContent,saae:document.getElementById('reference-saae-level')?.textContent,old:document.getElementById('status-pill')?.textContent,stations:[...document.querySelectorAll('[data-level-for]')].map(x=>x.textContent),chips:[...document.querySelectorAll('[data-chip-level]')].map(x=>x.textContent),source:document.getElementById('source-name')?.textContent,history:document.querySelector('.history')?.getBoundingClientRect().height,legend:document.querySelector('.legend')?.getBoundingClientRect().height,map:R(document.querySelector('${mode==='mobile'?'.map-mobile':'.river-svg'}')),left:R(document.querySelector('.left')),right:R(document.querySelector('.right'))}})()`);
    return value?.hero?.endsWith(' m')&&value.stations.length===8&&value.stations.every(x=>x.endsWith(' m'))?value:null;
   },20000);
   assert.equal(state.width,width);
   assert.ok(state.scrollWidth<=width+1,'overflow '+mode+': '+state.scrollWidth);
   assert.ok(state.bodyWidth<=width+1,'body overflow '+mode+': '+state.bodyWidth);
   assert.equal(state.hero,state.ref,'CPRM e nível principal divergentes');
   assert.equal(state.source,'SGB/SACE');
   assert.equal(state.stations.length,8);
   assert.equal(state.chips.length,8);
   assert.ok(state.chips.every(x=>x.endsWith(' m')));
   assert.ok(state.history>100&&state.map.height>100&&state.legend>20);
   assert.ok(state.left.width>0&&state.right.width>0);
   assert.equal(browser.events.filter(x=>x.method==='Runtime.exceptionThrown').length,0,'exceção JS no Edge');
   const external=browser.events.filter(x=>x.method==='Network.requestWillBeSent'&&/^https?:/.test(x.params.request.url)).map(x=>x.params.request.url);
   assert.deepEqual(external,[],'HTML offline fez acesso externo');
   const shot=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,fromSurface:true});
   const dest=path.join(out,'p0-'+mode+'.png');fs.writeFileSync(dest,Buffer.from(shot.data,'base64'));
   const filtered=await evaluate(`(()=>{document.querySelector('[data-period="48 h"]').click();return {pressed:document.querySelector('[data-period="48 h"]').getAttribute('aria-pressed'),title:document.getElementById('summary-title').textContent}})()`);
   assert.equal(filtered.pressed,'true');assert.ok(filtered.title.includes('48 h'));
   await evaluate(`document.querySelector('[data-period="24 h"]').click()`);
   await evaluate(`window.__P0_SNAPSHOT_BACKUP=window.__P0_SNAPSHOT;window.__P0_SNAPSHOT={};document.getElementById('refresh').click()`);
   const invalid=await waitFor(async()=>{const s=await evaluate(`({level:document.getElementById('current-level').textContent,status:document.getElementById('status-pill').textContent})`);return s.level==='Indisponível'?s:null});
   assert.equal(invalid.status,'Sem leitura');
   await evaluate(`window.__P0_SNAPSHOT=window.__P0_SNAPSHOT_BACKUP;document.getElementById('refresh').click()`);
   await waitFor(async()=>{const x=await evaluate(`document.getElementById('current-level').textContent`);return x?.endsWith(' m')});
   captures.push({mode,width,height,bytes:fs.statSync(dest).size,filename:dest,overflow:false,source:'SGB/SACE',stations:8,historyData:false,invalidState:'PASS',filter48h:'PASS'});
  }
  console.log(JSON.stringify({status:'PASS',captures}));
 }finally{
  if(browser){try{await browser.send('Browser.close')}catch{}browser.close()}
  try{child.kill()}catch{}
  try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:6,retryDelay:250})}catch{}
 }
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
