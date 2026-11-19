'use strict';
/* P-C01 REV04 F01: Edge headless via Puppeteer, SEM Playwright CLI,
 * somente localhost e fixtures sinteticas. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const root=path.resolve(__dirname,'../public');
const evidence=path.resolve(__dirname,'evidence');
const original=JSON.parse(fs.readFileSync(path.join(root,'data/snapshot.v1.json'),'utf8'));
let override=null;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/data/snapshot.v1.json'&&override){
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(override));return;
 }
 const filename=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!filename.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(filename,(err,b)=>{
  if(err){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':filename.endsWith('.js')?'text/javascript':
   filename.endsWith('.css')?'text/css':'text/html'});
  res.end(b);
 });
});
const sample=()=>{
 const now=Date.now(),iso=m=>new Date(now-m*60000).toISOString();
 const reading=(minutes,quality='validated')=>({
  station_code:'56850000',observed_at_utc:iso(minutes),fetched_at_utc:iso(minutes-1),
  level_cm:275,quality,source:'FIXTURE SINTETICA P-V01',source_quality_status:0
 });
 return {...original,generated_at:iso(0),mode:'operational',stale:false,
  publication_allowed:true,staging:null,
  source:{name:'FIXTURE LOCAL',official_url:'https://example.org/fixture'},
  health:{stale:false,last_success_at_utc:iso(1)},
  current:reading(10),history:[reading(40),reading(10)],
  historical_reference:reading(120,'historical_verified'),
  thresholds:null,forecast:{status:'experimental',probabilities:null}};
};
const scenarios=[
 ['health.publication_status BLOCKED',s=>s.health.publication_status='BLOCKED'],
 ['health.quality_status UNKNOWN',s=>s.health.quality_status='UNKNOWN'],
 ['snapshot.publication_status REJECTED',s=>s.publication_status='REJECTED'],
 ['source.publication_status DENIED',s=>s.source.publication_status='DENIED'],
 ['current.publication_status BLOCKED',s=>s.current.publication_status='BLOCKED'],
 ['history[1].publication_status BLOCKED',s=>s.history[1].publication_status='BLOCKED'],
 ['historical_reference.publication_status BLOCKED',s=>s.historical_reference.publication_status='BLOCKED'],
 ['forecast.publication_status DENIED',s=>s.forecast.publication_status='DENIED'],
 ['health.publication_status null',s=>s.health.publication_status=null],
 ['health.quality_status null',s=>s.health.quality_status=null],
 ['health.last_event unknown',s=>s.health.last_event='UNKNOWN'],
 ['health.last_success absent',s=>delete s.health.last_success_at_utc],
 ['health.last_success invalid',s=>s.health.last_success_at_utc='sem fuso'],
 ['health.last_success future',s=>s.health.last_success_at_utc=new Date(Date.now()+400000).toISOString()],
 ['current fetch > last_success',s=>s.current.fetched_at_utc=new Date(Date.now()+400000).toISOString()],
 ['history fetch > last_success',s=>s.history[1].fetched_at_utc=new Date(Date.now()+400000).toISOString()]
];
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+'/';
 const browser=await puppeteer.launch({headless:true,
  executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 const results=[],requests=[];
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  page.on('request',r=>requests.push(r.url()));
  const read=()=>page.evaluate(()=>({
   current:document.querySelector('#current-level').textContent,
   historical:document.querySelector('#historic-level').textContent,
   svg:!!document.querySelector('#chart svg'),
   table:document.querySelector('#history-rows').textContent,
   threshold:!!document.querySelector('#thresholds .threshold-list'),
   forecast:document.querySelector('#forecast-value').textContent
  }));
  const load=()=>page.goto(url,{waitUntil:'networkidle0',timeout:20000});
  override=sample();await load();
  const positive=await read();
  assert.match(positive.current,/2,75/);
  assert.match(positive.historical,/2,75/);
  assert.equal(positive.svg,true);
  assert.match(positive.table,/275/);
  assert.equal(positive.threshold,false,'F02 SHA nao aprovado continua HOLD');
  results.push({case:'controle-positivo',windows:1,status:'PASS'});
  for(const [label,mutate] of scenarios){
   override=sample();mutate(override);await load();
   for(const k of ['24h','48h','7d','30d']){
    await page.click('[data-range="'+k+'"]');
    const v=await read();
    assert.doesNotMatch(v.current,/2,75|275/,label+' '+k+' current');
    assert.doesNotMatch(v.historical,/2,75|275/,label+' '+k+' reference');
    assert.equal(v.svg,false,label+' '+k+' svg');
    assert.doesNotMatch(v.table,/275/,label+' '+k+' table');
    assert.equal(v.threshold,false,label+' '+k+' thresholds');
    assert.match(v.forecast,/Indispon/i,label+' '+k+' forecast');
   }
   if(label==='health.publication_status BLOCKED'){
    await page.screenshot({path:path.join(evidence,'P-C01_REV04_F01_HOLD.png'),fullPage:true});
   }
   results.push({case:label,windows:4,status:'PASS'});
  }
  assert.ok(requests.length>0);
  assert.ok(requests.every(u=>u.startsWith('http://127.0.0.1:')),
   'Apenas requisicoes localhost, sem ANA/SACE');
  const report={suite:'P-C01 REV04 F01 Edge',mode:'ENSAIO sintetico',
   tested_scenarios:scenarios.length,window_checks:scenarios.length*4,
   positive_control:true,requests_checked:requests.length,
   remote_requests:requests.filter(u=>!u.startsWith('http://127.0.0.1:')),
   results};
  fs.writeFileSync(path.join(evidence,'P-C01_REV04_F01_BROWSER_RESULTS.json'),
   JSON.stringify(report,null,2));
  console.log('REV04_F01_EDGE '+scenarios.length+'/'+scenarios.length+
   ' PASS; windows='+scenarios.length*4+'; requests='+requests.length);
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error('REV04_F01_EDGE_FAIL',e);process.exitCode=1;});
