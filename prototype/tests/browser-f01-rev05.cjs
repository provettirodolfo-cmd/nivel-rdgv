'use strict';
/* REV05 Edge independente do Node; fixtures locais e HTTP exclusivamente localhost. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const root=path.resolve(__dirname,'../public');
const evidence=path.resolve(__dirname,'evidence/REV05');
const original=JSON.parse(fs.readFileSync(path.join(root,'data/snapshot.v1.json'),'utf8'));
let fixture=null;
const server=http.createServer((req,res)=>{
 const urlPath=new URL(req.url,'http://127.0.0.1').pathname;
 if(urlPath==='/data/snapshot.v1.json'&&fixture){
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(fixture));return;
 }
 const file=path.resolve(root,'.'+(urlPath==='/'?'/index.html':urlPath));
 if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(file,(err,buf)=>{
  if(err){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':
   file.endsWith('.css')?'text/css':'text/html'});res.end(buf);
 });
});
const base=()=>{
 const now=Date.now(),iso=m=>new Date(now-m*60000).toISOString();
 const row=(m,q='validated')=>({station_code:'56850000',
  observed_at_utc:iso(m),fetched_at_utc:iso(m-1),level_cm:275,
  quality:q,source:'FIXTURE LOCAL REV05',source_quality_status:0});
 return {...original,generated_at:iso(0),mode:'operational',stale:false,
  publication_allowed:true,staging:null,
  source:{name:'FIXTURE LOCAL',official_url:'https://example.org/fixture'},
  health:{stale:false,last_success_at_utc:iso(1)},
  current:row(10),history:[row(40),row(10)],
  historical_reference:row(120,'historical_verified'),
  thresholds:null,forecast:{status:'experimental',probabilities:null}};
};
const scenarios=[
 ['snapshot-expired-120m',s=>{
  const generated=new Date(Date.parse(s.generated_at)-120*60000).toISOString();
  const last=new Date(Date.parse(s.generated_at)-121*60000).toISOString();
  s.generated_at=generated;s.health.last_success_at_utc=last;
  for(const p of [s.current,s.historical_reference,...s.history]){
   p.fetched_at_utc=new Date(Date.parse(p.fetched_at_utc)-121*60000).toISOString();
   p.observed_at_utc=new Date(Date.parse(p.observed_at_utc)-121*60000).toISOString();
  }
 }],
 ['snapshot-expired-61m',s=>{
  s.generated_at=new Date(Date.now()-61*60000).toISOString();
  s.health.last_success_at_utc=new Date(Date.now()-62*60000).toISOString();
 }],
 ['last-success-absent',s=>delete s.health.last_success_at_utc],
 ['last-success-null',s=>s.health.last_success_at_utc=null],
 ['last-success-invalid',s=>s.health.last_success_at_utc='data-invalida'],
 ['last-success-after-generation',s=>s.health.last_success_at_utc=new Date(Date.now()+60000).toISOString()],
 ['current-fetched-after-collection',s=>s.current.fetched_at_utc=new Date(Date.now()-30000).toISOString()],
 ['history-fetched-after-collection',s=>s.history[1].fetched_at_utc=new Date(Date.now()-30000).toISOString()],
 ['reference-fetched-after-collection',s=>s.historical_reference.fetched_at_utc=new Date(Date.now()-30000).toISOString()],
 ['generated-future',s=>{
  s.generated_at=new Date(Date.now()+7*60000).toISOString();
  s.health.last_success_at_utc=new Date(Date.now()+6*60000).toISOString();
 }],
 ['current-clock-reversed',s=>s.current.fetched_at_utc=new Date(Date.parse(s.current.observed_at_utc)-60000).toISOString()],
 ['current-clock-invalid',s=>s.current.fetched_at_utc='invalid'],
 ['quality-contradictory',s=>s.health.quality_status='UNKNOWN'],
 ['authorization-blocked',s=>s.forecast.publication_status='BLOCKED']
];
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await puppeteer.launch({headless:true,
  executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 const requests=[],results=[];
 try {
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  page.on('request',r=>requests.push(r.url()));
  const load=()=>page.goto(origin+'/',{waitUntil:'networkidle0',timeout:20000});
  const read=()=>page.evaluate(()=>({
   current:document.querySelector('#current-level').textContent,
   history:document.querySelector('#historic-level').textContent,
   svg:!!document.querySelector('#chart svg'),
   table:document.querySelector('#history-rows').textContent,
   thresholds:!!document.querySelector('#thresholds .threshold-list'),
   forecast:document.querySelector('#forecast-value').textContent
  }));
  fixture=base();await load();
  let positive=await read();
  assert.match(positive.current,/2,75/);
  assert.match(positive.history,/2,75/);
  assert.equal(positive.svg,true);assert.match(positive.table,/275/);
  assert.match(positive.forecast,/Experimental, não operacional/);
  assert.equal(positive.thresholds,false);
  results.push({case:'fresh-positive-control',status:'PASS'});
  for(const [label,mutate] of scenarios){
   fixture=base();mutate(fixture);await load();
   for(const w of ['24h','48h','7d','30d']){
    await page.click('[data-range="'+w+'"]');
    const v=await read();
    assert.equal(v.current,'—',label+' '+w+' current');
    assert.equal(v.history,'—',label+' '+w+' historical');
    assert.equal(v.svg,false,label+' '+w+' SVG');
    assert.doesNotMatch(v.table,/275/,label+' '+w+' table');
    assert.equal(v.thresholds,false,label+' '+w+' thresholds');
    assert.match(v.forecast,/Indisponível/,label+' '+w+' forecast');
   }
   if(label==='snapshot-expired-120m'){
    await page.screenshot({path:path.join(evidence,'P-C01_REV05_EXPIRED_EDGE.png'),fullPage:true});
   }
   results.push({case:label,windows:4,status:'PASS'});
  }
  // Aba com fixture inicialmente fresca: ao avancar relogio e trocar janela,
  // a revalidacao deve revogar TODAS as superficies sem fetch.
  fixture=base();await load();
  const countBefore=requests.length;
  await page.evaluate(()=>{const old=Date.now;Date.now=()=>old()+125*60000;});
  await page.click('[data-range="48h"]');
  const expiredInTab=await read();
  assert.equal(expiredInTab.current,'—');assert.equal(expiredInTab.history,'—');
  assert.equal(expiredInTab.svg,false);assert.equal(expiredInTab.thresholds,false);
  assert.match(expiredInTab.forecast,/Indisponível/);
  assert.equal(requests.length,countBefore,'troca de janela nao provoca fetch');
  results.push({case:'open-tab-time-advance',windows:1,status:'PASS'});
  assert.ok(requests.length>0);
  assert.deepEqual(requests.filter(u=>!u.startsWith(origin+'/')),[]);
  const report={suite:'P-C01 REV05 F01.2 Edge',mode:'ENSAIO LOCAL',
   scenarios:scenarios.length,window_checks:scenarios.length*4+1,
   requests_checked:requests.length,external_requests:[],
   results};
  fs.writeFileSync(path.join(evidence,'P-C01_REV05_EDGE_RESULTS.json'),JSON.stringify(report,null,2));
  console.log('REV05_EDGE '+scenarios.length+'/'+scenarios.length+
   ' negatives PASS, windows='+report.window_checks+', external=0');
 } finally {
  await browser.close();await new Promise(ok=>server.close(ok));
 }
})().catch(e=>{console.error('REV05_EDGE_FAIL',e);process.exitCode=1;});
