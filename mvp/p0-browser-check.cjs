/* Verificação visual P0 local, sem deploy. Requer playwright fornecido por PLAYWRIGHT_MODULE. */
const {strict:assert}=require('node:assert');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const root=path.join(__dirname,'site');
 const offlineFile=process.env.P0_OFFLINE_FILE;
 const out=process.env.P0_SCREENSHOT_DIR||path.join(__dirname,'.p0-artifacts');
 const edge=process.env.P0_EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
 const api=process.env.P0_SNAPSHOT_URL||'https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/api/snapshot';
 fs.mkdirSync(out,{recursive:true});
 // Leitura real de produção usada apenas como snapshot de teste, nunca escrita no D1.
 let sample=null;
 if(!offlineFile){
  const response=await fetch(api);
  assert.equal(response.status,200,'snapshot publicado precisa estar disponível');
  sample=await response.json();
  assert.equal(sample.schema,'nivel-rdgv.publication.v1');
 }
 const browser=await chromium.launch({headless:true,executablePath:edge});
 try{
  for(const [mode,width,height] of [['desktop',1440,900],['mobile',390,844]]){
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mode==='mobile',hasTouch:mode==='mobile'});
   const page=await ctx.newPage();
   const calls=[],externalCalls=[];
   page.on('request',request=>{if(/^https?:/i.test(request.url()))externalCalls.push(request.url());});
   if(sample)await page.addInitScript(frozen=>{
     const originalFetch=window.fetch.bind(window);
     window.fetch=(input,options)=>String(input)==='/api/snapshot'
       ?Promise.resolve(new Response(JSON.stringify(frozen),{status:200,headers:{'Content-Type':'application/json'}}))
       :originalFetch(input,options);
   },sample);
   page.on('request',request=>{if(request.url().includes('/api/history'))calls.push(request.url());});
   await page.goto(pathToFileURL(offlineFile||path.join(root,'index.html')).href,{waitUntil:'load'});
   await page.waitForFunction(()=>document.getElementById('current-level').textContent!=='Nível indisponível');
   const state=await page.evaluate(()=>{
     const rect=id=>{const r=document.getElementById(id).getBoundingClientRect();return {left:r.left,right:r.right,width:r.width}};
     return {innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyScrollWidth:document.body.scrollWidth,
       level:document.getElementById('current-level').textContent,
       cprm:document.getElementById('reference-cprm-level').textContent,
       saae:document.getElementById('reference-saae-level').textContent,
       historyHidden:document.querySelector('.history').hidden,
       hero:rect('current-level'),saaeBox:rect('reference-saae-level'),references:rect('referencias'),
       navLinks:document.querySelectorAll('.site-nav a').length};
   });
   assert.ok(state.scrollWidth<=width+1,mode+' scroll horizontal: '+JSON.stringify(state));
   assert.ok(state.bodyScrollWidth<=width+1,mode+' body overflow: '+JSON.stringify(state));
   assert.equal(state.historyHidden,true,'P1 não aparece em P0');
   assert.ok(state.level.endsWith(' m'),mode+' precisa mostrar leitura da fonte oficial');
   assert.equal(state.level,state.cprm,'nível direto deve corresponder à régua SGB');
   assert.equal(calls.length,0,'P0 não deve fazer consulta à rota histórica');
   if(offlineFile)assert.equal(externalCalls.length,0,'Prévia offline não pode fazer requisição externa: '+externalCalls);
   assert.ok(state.hero.left>=0&&state.hero.right<=width+1,mode+' valor da régua precisa caber');
   assert.ok(state.hero.right<state.saaeBox.left,mode+' CPRM e SAAE devem aparecer lado a lado');
   assert.ok(state.saaeBox.right<=width+1,mode+' régua SAAE deve caber na viewport');
   const dest=path.join(out,'p0-'+mode+'.png');
   await page.screenshot({path:dest,fullPage:true});
   console.log(JSON.stringify({mode,screenshot:dest,...state}));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err.stack||err);process.exitCode=1});
