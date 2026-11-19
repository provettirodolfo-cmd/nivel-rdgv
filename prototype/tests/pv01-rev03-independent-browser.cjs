'use strict';
/* P-V01 REV03: navegador Edge/CDP; testes próprios, dados sintéticos, rede localhost. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const adapter=require('./evidence/REV05/cdp-puppeteer-compat.cjs');
const pub=path.resolve(__dirname,'../public'),dest=path.join(__dirname,'evidence/P-V01_REV03');
fs.mkdirSync(dest,{recursive:true});
let fixture=null;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/data/snapshot.v1.json'&&fixture){
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(fixture));return;
 }
 const file=path.resolve(pub,'.'+(pathname==='/'?'/index.html':pathname));
 if(!(file===pub||file.startsWith(pub+path.sep))){res.writeHead(403);res.end();return;}
 fs.readFile(file,(err,b)=>{
  if(err){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});
  res.end(b);
 });
});
function fixtureFresh(){
 const now=Date.now(),at=m=>new Date(now-m*60000).toISOString();
 const row=(m,q='validated')=>({station_code:'56850000',observed_at_utc:at(m),
  fetched_at_utc:at(m-1),level_cm:314,source:'P-V01 REV03 TESTE LOCAL',
  quality:q,source_quality_status:0});
 return {schema:'monitor-rio-doce.snapshot.v1',contract:'P-A01.G1.v2',
  generated_at:at(1),station:{code:'56850000'},
  source:{name:'P-V01 FIXTURE LOCAL',official_url:'https://example.invalid/offline'},
  mode:'operational',publication_allowed:true,stale:false,staging:null,
  health:{stale:false,last_success_at_utc:at(2)},
  current:row(12),history:[row(49),row(16)],
  historical_reference:row(240,'historical_verified'),
  thresholds:null,forecast:{status:'experimental',probabilities:null}};
}
const cases=[
 ['expired_120_121',s=>{
  const now=Date.now(),at=m=>new Date(now-m*60000).toISOString();
  s.generated_at=at(120);s.health.last_success_at_utc=at(121);
  s.current={...s.current,observed_at_utc:at(139),fetched_at_utc:at(138)};
  s.history=s.history.map((r,i)=>({...r,observed_at_utc:at(170-i*8),
   fetched_at_utc:at(169-i*8)}));
  s.historical_reference={...s.historical_reference,
   observed_at_utc:at(300),fetched_at_utc:at(299)};
 }],
 ['last_success_missing',s=>delete s.health.last_success_at_utc],
 ['last_success_after_generation',s=>s.health.last_success_at_utc=
   new Date(Date.now()+60000).toISOString()],
 ['current_observed_after_fetch',s=>s.current.observed_at_utc=
   new Date(Date.parse(s.current.fetched_at_utc)+60000).toISOString()],
 ['forecast_BLOCKED',s=>s.forecast.publication_status='BLOCKED'],
 ['source_UNKNOWN',s=>s.source.quality_status='UNKNOWN'],
 ['last_success_expired_snapshot_fresh',s=>{
  s.generated_at=new Date(Date.now()-50*60000).toISOString();
  s.health.last_success_at_utc=new Date(Date.now()-61*60000).toISOString();
 }],
 ['read_after_last_success',s=>s.current.fetched_at_utc=
  new Date(Date.now()-10000).toISOString()]
];
const windows=['24h','48h','7d','30d'];
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser,requests=[],results=[];
 try{
  browser=await adapter.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  page.on('request',r=>requests.push(r.url()));
  await page.addInitScript(()=>{
   window.__rev03_timers=[];
   const previous=window.setInterval;
   window.setInterval=(fn,ms)=>{window.__rev03_timers.push({fn,ms});return previous(fn,ms);};
  });
  const load=()=>page.goto(origin+'/',{waitUntil:'networkidle0',timeout:25000});
  const read=()=>page.evaluate(()=>({
   current:document.querySelector('#current-level').textContent,
   ref:document.querySelector('#historic-level').textContent,
   svg:!!document.querySelector('#chart svg'),
   table:document.querySelector('#history-rows').textContent,
   limiar:!!document.querySelector('#thresholds .threshold-list'),
   forecast:document.querySelector('#forecast-value').textContent,
   note:document.querySelector('#historic-origin').textContent
  }));
  function negative(v,l){
   assert.equal(v.current,'—',l+' current');assert.equal(v.ref,'—',l+' reference');
   assert.equal(v.svg,false,l+' svg');assert.doesNotMatch(v.table,/314/,l+' table');
   assert.equal(v.limiar,false,l+' thresholds');
   assert.match(v.forecast,/Indisponível/,l+' forecast');
  }
  fixture=fixtureFresh();await load();const good=await read();
  assert.match(good.current,/3,14/);assert.match(good.ref,/3,14/);
  assert.equal(good.svg,true);assert.match(good.table,/314/);
  assert.match(good.forecast,/Experimental, não operacional/);
  assert.match(good.note,/NÃO É NÍVEL ATUAL/);
  assert.equal(good.limiar,false);
  results.push({case:'positive_authorized',pass:true});
  for(const [name,change] of cases){
   fixture=fixtureFresh();change(fixture);await load();
   for(const w of windows){
    await page.click('[data-range="'+w+'"]');
    negative(await read(),name+' '+w);
   }
   if(name==='expired_120_121')await page.screenshot({
    path:path.join(dest,'PV01_REV03_EXPIRED_EDGE.png'),fullPage:true});
   results.push({case:name,pass:true,windows:4});
  }
  fixture=fixtureFresh();await load();
  const before=requests.length;
  const countTimers=await page.evaluate(()=>{
   const timer=window.__rev03_timers.find(x=>x.ms===30000);
   if(!timer)return 0;
   const realDateNow=Date.now;Date.now=()=>realDateNow()+125*60000;
   timer.fn();return window.__rev03_timers.length;
  });
  assert.ok(countTimers>0,'intervalo de revogação não registrado');
  negative(await read(),'open_tab_timer');
  assert.equal(requests.length,before,'intervalo não consulta rede');
  results.push({case:'open_tab_timer',pass:true,no_network:true});
  fixture=fixtureFresh();await load();
  const count=requests.length;
  await page.evaluate(()=>{const orig=Date.now;Date.now=()=>orig()+125*60000;});
  for(const w of windows){await page.click('[data-range="'+w+'"]');
    negative(await read(),'open_tab_change '+w);}
  assert.equal(requests.length,count,'troca de janela não consulta rede');
  results.push({case:'open_tab_change',pass:true,windows:4,no_network:true});
  const external=requests.filter(u=>!u.startsWith(origin+'/'));
  assert.deepEqual(external,[],'requisições fora de localhost');
  const report={suite:'PV01_REV03_INDEPENDENT_EDGE',base:'980a0a51bc5f4be8ff0a028068f44d45edad9ed2',
   scenarios:results,requests:requests.length,external_requests:external,windows_negative:cases.length*4+5,
   decision:'PASS'};
  fs.writeFileSync(path.join(dest,'PV01_REV03_EDGE_RESULTS.json'),JSON.stringify(report,null,2));
  console.log('PV01_REV03_EDGE PASS; negatives='+cases.length+
   '; windows='+report.windows_negative+'; requests='+requests.length+'; external=0');
 }finally{if(browser)await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(err=>{console.error('PV01_REV03_EDGE_FAIL',err);process.exitCode=1;});
