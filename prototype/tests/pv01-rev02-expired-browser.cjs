'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const root=path.resolve(__dirname,'../public'),out=path.join(__dirname,'evidence');
const original=JSON.parse(fs.readFileSync(path.join(root,'data/snapshot.v1.json'),'utf8'));
const now=Date.now(),iso=m=>new Date(now-m*60000).toISOString();
const reading=(m,q='validated')=>({station_code:'56850000',
 observed_at_utc:iso(m),fetched_at_utc:iso(m-1),level_cm:275,
 quality:q,source:'FIXTURE TEMPORAL P-V01 REV02',source_quality_status:0});
const fresh=()=>({...original,generated_at:iso(0),mode:'operational',
 stale:false,publication_allowed:true,staging:null,
 source:{name:'FIXTURE P-V01',official_url:'https://example.org/fixture'},
 health:{stale:false,last_success_at_utc:iso(1)},current:reading(10),
 history:[reading(40),reading(10)],
 historical_reference:reading(120,'historical_verified'),
 thresholds:null,forecast:{status:'experimental',probabilities:null}});
const expired=()=>{
 const p=fresh();
 p.generated_at=iso(120);
 p.health.last_success_at_utc=iso(121);
 p.current=reading(130);
 p.history=[reading(155),reading(130)];
 p.historical_reference=reading(160,'historical_verified');
 return p;
};
let override=expired();
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/data/snapshot.v1.json'){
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
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const browser=await puppeteer.launch({headless:true,
  executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 try{
  const page=await browser.newPage(),requests=[];
  page.on('request',r=>requests.push(r.url()));
  await page.setViewport({width:1440,height:900});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const read=()=>page.evaluate(()=>({
   current:document.querySelector('#current-level').textContent,
   historical:document.querySelector('#historic-level').textContent,
   svg:!!document.querySelector('#chart svg'),
   table:document.querySelector('#history-rows').textContent,
   threshold:!!document.querySelector('#thresholds .threshold-list'),
   forecast:document.querySelector('#forecast-value').textContent}));
  override=fresh();await page.goto(url,{waitUntil:'networkidle0'});
  const positive=await read();
  assert.match(positive.current,/2,75/);
  assert.match(positive.forecast,/Experimental/);
  override=expired();await page.goto(url,{waitUntil:'networkidle0'});
  const windows=[];
  for(const w of ['24h','48h','7d','30d']){
   await page.click('[data-range="'+w+'"]');
   const v=await read();
   windows.push({window:w,...v});
  }
  const local_only=requests.every(u=>u.startsWith('http://127.0.0.1:'));
  const others_blocked=windows.every(v=>v.current==='—'&&v.historical==='—'&&
   v.svg===false&&!/275/.test(v.table)&&v.threshold===false);
  const forecast_blocked=windows.every(v=>/Indispon/i.test(v.forecast));
  const report={case:'expired_snapshot_forecast',now:iso(0),
   generated_at:override.generated_at,last_success:override.health.last_success_at_utc,
   local_only,request_count:requests.length,others_blocked,forecast_blocked,
   positive_control:positive,windows,
   decision:local_only&&others_blocked&&forecast_blocked?'PASS':'FAIL'};
  fs.writeFileSync(path.join(out,'P-V01_REV02_EXPIRED_EDGE.json'),JSON.stringify(report,null,2));
  await page.screenshot({path:path.join(out,'P-V01_REV02_EXPIRED_EDGE.png'),fullPage:true});
  console.log(JSON.stringify(report));
  assert.ok(local_only,'browser must be local only');
  assert.ok(others_blocked,'other surfaces must remain blocked');
  assert.ok(forecast_blocked,'expired snapshot must hide forecast on all four windows');
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error('P_V01_REV02_FAIL',e);process.exitCode=1;});
