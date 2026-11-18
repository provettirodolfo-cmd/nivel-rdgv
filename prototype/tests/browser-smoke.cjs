'use strict';
/* Teste navegador local sem Playwright CLI, sem tráfego externo, sem publicação. */
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const publicDir=path.resolve(__dirname,'../public');
const outputDir=path.resolve(__dirname,'evidence');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
let override=null;
const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/data/snapshot.v1.json')&&override!==null){
    const status=override.status||200;
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(override.body);return;
  }
  let url;
  try{url=new URL(req.url,'http://localhost');}catch{res.writeHead(400);res.end();return;}
  const route=url.pathname==='/'?'/index.html':url.pathname;
  const full=path.resolve(publicDir,'.'+decodeURIComponent(route));
  if(!full.startsWith(publicDir+path.sep)){res.writeHead(403);res.end();return;}
  fs.readFile(full,(err,body)=>{
    if(err){res.writeHead(404);res.end('Not found');return;}
    res.writeHead(200,{'Content-Type':MIME[path.extname(full)]||'text/plain','Cache-Control':'no-store'});
    res.end(body);
  });
});
const record=[];
const check=(label,fn)=>{try{fn();record.push({test:label,status:'PASS'});}
 catch(e){record.push({test:label,status:'FAIL',message:e.message});throw e;}};
const iso=ms=>new Date(ms).toISOString();
const sample=(now)=>{
  const row=(offsetMin,level)=>({station_code:'56850000',observed_at_utc:iso(now-offsetMin*60000),
     fetched_at_utc:iso(now-(offsetMin-1)*60000),level_cm:level,quality:'validated',
     source:'FIXTURE SINTÉTICA, TESTE LOCAL'});
  return {schema:'monitor-rio-doce.snapshot.v1',contract:'P-A01.G1.v2',
    generated_at:iso(now),mode:'operational',stale:false,
    source:{name:'FIXTURE',official_url:'https://sace.sgb.gov.br/doce/'},
    station:{code:'56850000',name:'GV',river:'Rio Doce'},
    publication_allowed:true,health:{stale:false,collector:'TEST_FIXTURE',last_success_at_utc:iso(now-10000)},
    current:row(10,273),history:[row(40,270),row(10,273)],
    historical_reference:null,thresholds:{verified:false},forecast:{status:'not_validated'}};
};
(async()=>{
 fs.mkdirSync(outputDir,{recursive:true});
 const address=await new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address())));
 const url='http://127.0.0.1:'+address.port+'/';
 const browser=await puppeteer.launch({
   executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
   headless:true,args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']
 });
 try{
  const page=await browser.newPage();
  await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  const demo=await page.evaluate(()=>({
    warning:document.getElementById('demo-warning').textContent,
    level:document.getElementById('current-level').textContent,
    chart:!!document.querySelector('#chart svg'),
    sourceCount:performance.getEntriesByType('resource').filter(x=>x.name.includes('sace.sgb.gov.br')||x.name.includes('ana.gov.br')).length,
    tableCaption:!!document.querySelector('.history-table caption')
  }));
  check('REV00 demonstrativo não mostra nível atual',()=>assert.equal(demo.level,'—'));
  check('REV00 sem curva artificial',()=>assert.equal(demo.chart,false));
  check('aviso demonstração permanente',()=>assert.match(demo.warning,/DEMONSTRAÇÃO/));
  check('site nunca consulta fonte externa',()=>assert.equal(demo.sourceCount,0));
  check('tabela textual existe',()=>assert.equal(demo.tableCaption,true));
  await page.screenshot({path:path.join(outputDir,'P-C01_demo_desktop_1440.png'),fullPage:true});
  await page.keyboard.press('Tab');
  const focusSkip=await page.evaluate(()=>document.activeElement?.classList.contains('skip-link'));
  check('teclado alcança link pular para conteúdo',()=>assert.equal(focusSkip,true));
  await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  const mobile=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
     ranges:[...document.querySelectorAll('[data-range]')].map(x=>x.getAttribute('aria-pressed')),
     ariaLive:document.querySelectorAll('[aria-live]').length}));
  check('mobile 390 sem overflow horizontal',()=>assert.ok(mobile.scrollWidth<=mobile.width,
    JSON.stringify(mobile)));
  check('seletor acessível com um período ativo',()=>assert.deepEqual(mobile.ranges,['true','false','false','false']));
  check('áreas de anúncio de status ao leitor de tela',()=>assert.ok(mobile.ariaLive>=2));
  await page.screenshot({path:path.join(outputDir,'P-C01_demo_mobile_390.png'),fullPage:true});
  await page.setViewport({width:320,height:700,deviceScaleFactor:1,isMobile:true});
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  check('mobile 320 sem overflow horizontal',()=>assert.ok(overflow<=1,'scroll extra: '+overflow));
  await page.setViewport({width:1200,height:800,deviceScaleFactor:1,isMobile:false});
  override={body:'{"schema":'};
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  async function awaitText(){return page.$eval('#data-status',e=>e.textContent)}
  const malformed=await awaitText();
  check('JSON truncado apresenta falha segura',()=>assert.match(malformed,/Indisponível/));
  const badSvg=await page.$('#chart svg');
  check('JSON truncado não exibe gráfico',()=>assert.equal(badSvg,null));
  await page.screenshot({path:path.join(outputDir,'P-C01_falha_json.png'),fullPage:true});
  override={body:JSON.stringify({...sample(Date.now()),schema:'monitor-rio-doce.snapshot.v2'})};
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
   const incompatible=await awaitText();
  check('schema v2 rejeitado em UI',()=>assert.match(incompatible,/Schema incompatível/));
  override={status:503,body:'{"error":"offline"}'};
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
   const httpErr=await awaitText();
  check('erro de rede 503 aparece em UI',()=>assert.match(httpErr,/HTTP 503/));
  override={body:JSON.stringify(sample(Date.now()))};
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  const curve=await page.$('#chart svg');
  check('histórico 2 pontos certificados produz SVG',()=>assert.ok(curve));
   const trCount=await page.$$eval('#history-rows tr',els=>els.length);
  check('tabela contém 2 medições da fixture',()=>assert.equal(trCount,2));
  await page.click('[data-range="48h"]');
  const pressed=await page.$eval('[data-range="48h"]',x=>x.getAttribute('aria-pressed'));
  check('seleção de 48h funcional por clique',()=>assert.equal(pressed,'true'));
  await page.evaluate(()=>{
    const tag=document.createElement('div');
    tag.textContent='FIXTURE SINTÉTICA DE TESTE, VALORES FICTÍCIOS, NÃO SÃO DADOS DO RIO';
    tag.setAttribute('role','note');
    tag.style.cssText='background:#801a1a;color:#fff;font:bold 17px system-ui;padding:14px;text-align:center';
    document.body.prepend(tag);
  });
  await page.screenshot({path:path.join(outputDir,'P-C01_fixture_curva_sintetica.png'),fullPage:true});
  override={body:JSON.stringify({...sample(Date.now()),current:null,health:{stale:true,last_success_at:null},
    mode:'unverified_staging',publication_allowed:false,history:[]})};
  await page.reload({waitUntil:'domcontentloaded',timeout:15000});
  await page.waitForFunction(()=>document.getElementById('data-status')?.textContent !== 'Carregando dados públicos...', {timeout:10000});
  const current=await page.$eval('#current-level',e=>e.textContent);
  const svg=await page.$('#chart svg');
  check('staging P-B01 não representa estado atual',()=>assert.equal(current,'—'));
  check('staging P-B01 não desenha curva',()=>assert.equal(svg,null));
  const summary={date:new Date().toISOString(),browser:'Microsoft Edge headless via Puppeteer API',
    source:'snapshot público REV00 real para capturas; fixtures só em memória para testes',results:record};
  fs.writeFileSync(path.join(outputDir,'P-C01_BROWSER_EVIDENCE.json'),JSON.stringify(summary,null,2));
  console.log('BROWSER_TESTS '+record.length+' PASS; screenshots '+outputDir);
 } finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error('BROWSER_TEST_FAIL',e);process.exitCode=1;});
