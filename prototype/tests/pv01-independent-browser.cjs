'use strict';
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const assert=require('node:assert/strict');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const root=path.resolve(__dirname,'../public');
const out=path.join(__dirname,'evidence','P-V01_REV01_F01_RESIDUAL_BROWSER.png');
const actual=JSON.parse(fs.readFileSync(path.join(root,'data/snapshot.v1.json'),'utf8'));
const clock=Date.now();
const iso=m=>new Date(clock-m*60000).toISOString();
const rd=m=>({station_code:'56850000',observed_at_utc:iso(m),
 fetched_at_utc:iso(m-1),level_cm:275,quality:'validated',
 source:'FIXTURE SINTETICA NAO OPERACIONAL',source_quality_status:0});
const payload={...actual,generated_at:iso(0),mode:'operational',stale:false,
 publication_allowed:true,staging:null,
 source:{name:'FIXTURE SINTETICA',official_url:'https://example.org/fixture'},
 health:{stale:false,last_success_at_utc:iso(1),publication_status:'BLOCKED'},
 current:rd(10),history:[rd(40),rd(10)],
 historical_reference:{...rd(1440),quality:'historical_verified'},
 forecast:{status:'not_validated',probabilities:null}};
const srv=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/data/snapshot.v1.json'){
 res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(payload));return;}
 const f=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!f.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(f,(e,b)=>{
  if(e){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html'});
  res.end(b);
 });
});
(async()=>{
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
 const browser=await puppeteer.launch({headless:true,
 executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 try{
 const p=await browser.newPage();const reqs=[];
 p.on('request',r=>reqs.push(r.url()));
 const url='http://127.0.0.1:'+srv.address().port+'/';
 await p.goto(url,{waitUntil:'networkidle0'});
 const rendered=await p.evaluate(()=>({
 current:document.querySelector('#current-level').textContent,
 historical:document.querySelector('#historic-level').textContent,
 svg:!!document.querySelector('#chart svg'),
 table:document.querySelector('#history-rows').textContent,
 status:document.querySelector('#data-status').textContent
 }));
 await p.screenshot({path:out,fullPage:true});
 assert.ok(reqs.every(x=>x.startsWith('http://127.0.0.1:')));
 assert.notEqual(rendered.current,'—');
 assert.notEqual(rendered.historical,'—');
 assert.equal(rendered.svg,true);
 assert.match(rendered.table,/275/);
 console.log('P_V01_INDEPENDENT_COUNTEREXAMPLE CONFIRMED '+JSON.stringify(rendered));
 console.log('EVIDENCE '+out);
 } finally {await browser.close();await new Promise(ok=>srv.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;});
