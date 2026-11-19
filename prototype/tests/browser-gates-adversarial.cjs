'use strict';
/* P-C01 REV03: testes visuais adversariais, somente localhost e dados sinteticos. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const dir=path.resolve(__dirname,'../public'),evidence=path.resolve(__dirname,'evidence');
const original=JSON.parse(fs.readFileSync(path.join(dir,'data/snapshot.v1.json'),'utf8'));
let override;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/data/snapshot.v1.json'&&override){
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
   res.end(JSON.stringify(override));return;
 }
 const filename=path.resolve(dir,'.'+(pathname==='/'?'/index.html':pathname));
 if(!filename.startsWith(dir+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(filename,(err,buf)=>{if(err){res.writeHead(404);res.end();return;}
  const ext=path.extname(filename);
  res.writeHead(200,{'Content-Type':ext==='.js'?'text/javascript':ext==='.css'?'text/css':ext==='.html'?'text/html':'application/json'});
  res.end(buf);
 });
});
const now=()=>Date.now();
const iso=(t)=>new Date(t).toISOString();
const sample=()=>{
 const t=now();
 const reading=(age,cm,patch={})=>({station_code:'56850000',
   observed_at_utc:iso(t-age*60000),fetched_at_utc:iso(t-(age-1)*60000),
   level_cm:cm,source:'FIXTURE SINTETICA, SEM DADOS DO RIO',quality:'validated',...patch});
 return {...original,generated_at:iso(t),mode:'operational',stale:false,publication_allowed:true,
  source:{name:'FIXTURE SINTETICA',official_url:'https://example.org/fixture'},
  staging:null,health:{stale:false,collector:'FIXTURE',last_success_at_utc:iso(t-20000)},
  current:reading(10,272),history:[reading(40,270),reading(10,272)],
  historical_reference:reading(500,269,{quality:'historical_verified'}),
  thresholds:{verified:true,validity_status:'homologated',source:'SGB',
   station_code:'56850000',attention_cm:300,alert_cm:320,flood_cm:360,
   valid_from:iso(t-2*86400000),valid_until:iso(t+2*86400000),
   verified_at:iso(t-86400000),
   evidence:{document_url:'https://example.org/unaudited',
    document_sha256:'f'.repeat(64),document_id:'DECLARACAO-FALSA',
    approved_at:iso(t-86400000),approved_by:'NAO_VERIFICADO'}},
  forecast:{status:'not_validated',probabilities:null}};
};
const results=[],assertState=(v,label)=>{
 assert.equal(v.level,'—',label+' nivel');
 assert.equal(v.reference,'—',label+' referencia historica');
 assert.equal(v.chart,false,label+' curva');
 assert.match(v.table,/Nenhuma medição/,label+' tabela');
 assert.equal(v.threshold,false,label+' limiares');
};
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const address=await new Promise(ok=>server.listen(0,'127.0.0.1',()=>ok(server.address())));
 const target='http://127.0.0.1:'+address.port+'/';
 const browser=await puppeteer.launch({headless:true,
  executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});
  const requests=[];page.on('request',r=>requests.push(r.url()));
  async function view(){
   await page.goto(target,{waitUntil:'domcontentloaded',timeout:20000});
   await page.waitForFunction(()=>document.querySelector('#data-status')?.textContent!=='Carregando dados públicos...',{timeout:10000});
   return page.evaluate(()=>({
    level:document.querySelector('#current-level').textContent,
    reference:document.querySelector('#historic-level').textContent,
    chart:!!document.querySelector('#chart svg'),
    table:document.querySelector('#history-rows').textContent,
    threshold:!!document.querySelector('#thresholds .threshold-list'),
    status:document.querySelector('#data-status').textContent
   }));
  }
  async function check(label,mutate){
   override=sample();mutate(override);
   const v=await view();assertState(v,label);
   results.push({label,status:'PASS',surfaces:['current','reference','chart','table','thresholds']});
  }
  await check('F01-health-stale',s=>{s.health.stale=true;});
  await check('F01-PUBLICATION_HOLD-last-event',s=>{s.health.last_event='PUBLICATION_HOLD';});
  await check('F01-quality-flags',s=>{s.health.quality_flags=['QC_NOT_EXPOSED'];});
  await check('F01-staging-presente',s=>{s.staging={quality_flags:['PUBLICATION_HOLD']};});
  await check('F01-unverified-staging',s=>{s.mode='unverified_staging';});
  await check('F01-publication-false',s=>{s.publication_allowed=false;});
  await check('F01-stale-global',s=>{s.stale=true;});
  await check('F01-source-unverified',s=>{s.source.name='UNVERIFIED_STAGING';});
  await check('F03-ref-station-divergente-em-HOLD',s=>{
    s.mode='unverified_staging';s.historical_reference.station_code='99999999';
  });
  await check('F03-ref-qualidade-insuficiente',s=>{
    s.historical_reference.quality='historical_reported';
    s.current=null;s.history=[];
  });
  await check('F03-ref-null',s=>{s.historical_reference.level_cm=null;s.current=null;s.history=[];});
  await check('F03-ref-fuso-ausente',s=>{
    s.historical_reference.observed_at_utc='2026-11-18 13:00:00';s.current=null;s.history=[];
  });
  // F02 e independente dos dados correntes validos: nem um documento ficticio libera limiar.
  override=sample();
  let positive=await view();
  assert.equal(positive.chart,true,'fixture de curva continua funcional');
  assert.notEqual(positive.level,'—','fixture de nivel continua funcional');
  assert.notEqual(positive.reference,'—','referencia sintetica com qualidade passa');
  assert.equal(positive.threshold,false,'F02 declaracoes e SHA declarativo nao homologam');
  results.push({label:'F02-thresholds-with-declarative-proof-stay-HOLD',status:'PASS'});
  await page.evaluate(()=>{
    const tag=document.createElement('div');
    tag.textContent='CONTRAPROVA SINTETICA: LIMIARES FICTICIOS NAO PUBLICAVEIS';
    tag.style.cssText='padding:16px;background:#7d1722;color:white;font:bold 18px system-ui';
    document.body.prepend(tag);
  });
  await page.screenshot({path:path.join(evidence,'P-C01_REV03_F02_LIMIARES_HOLD.png'),fullPage:true});
  await check('F02-thresholds-with-health-HOLD',s=>{s.health.stale=true;});
  await page.evaluate(()=>{
    const tag=document.createElement('div');
    tag.textContent='CONTRAPROVA SINTETICA: F01/F02/F03 TODAS AS SUPERFICIES BLOQUEADAS';
    tag.style.cssText='padding:16px;background:#7d1722;color:white;font:bold 18px system-ui';
    document.body.prepend(tag);
  });
  await page.screenshot({path:path.join(evidence,'P-C01_REV03_F01_F02_F03_HOLD.png'),fullPage:true});
  assert.ok(requests.every(url=>url.startsWith('http://127.0.0.1:')),'nenhuma consulta externa');
  results.push({label:'no-ANA-SACE-visitor-requests',status:'PASS'});
  const out={source:'P-C01 REV03 Edge headless, fixtures em memoria exclusivamente',
   test_count:results.length,requests_checked:requests.length,results};
  fs.writeFileSync(path.join(evidence,'P-C01_REV03_ADVERSARIAL_BROWSER_RESULTS.json'),JSON.stringify(out,null,2));
  console.log('P_C01_REV03_BROWSER '+results.length+'/'+results.length+' PASS');
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error('P_C01_REV03_BROWSER_FAIL',e);process.exitCode=1;});
