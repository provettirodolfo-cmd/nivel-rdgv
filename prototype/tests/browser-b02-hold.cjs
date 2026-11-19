'use strict';
/* P-C01: ensaio browser com snapshot real do commit B02, fixtures isoladas em memória. */
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const puppeteer=require(process.env.RDGV_PUPPETEER_MODULE||'puppeteer');
const publicDir=path.resolve(__dirname,'../public');
const evidence=path.join(__dirname,'evidence');
const hold=JSON.parse(fs.readFileSync(path.join(publicDir,'data/snapshot.v1.json'),'utf8'));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
let override=null;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/data/snapshot.v1.json'&&override){
   res.writeHead(override.status||200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
   res.end(override.body||'');return;
 }
 const file=path.resolve(publicDir,'.'+(pathname==='/'?'/index.html':decodeURIComponent(pathname)));
 if(!file.startsWith(publicDir+path.sep)){res.writeHead(403);res.end();return;}
 fs.readFile(file,(err,body)=>{
  if(err){res.writeHead(404);res.end('not found');return;}
  res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'text/plain','Cache-Control':'no-store'});
  res.end(body);
 });
});
const results=[];
const check=(label,fn)=>{
 try{fn();results.push({label,status:'PASS'});}
 catch(err){results.push({label,status:'FAIL',error:err.message});throw err;}
};
const stamp=(ms)=>new Date(ms).toISOString();
const fixture=(args={})=>{
 const now=Date.now();
 const reading=(ago,cm)=>({station_code:'56850000',observed_at_utc:stamp(now-ago*60000),
  fetched_at_utc:stamp(now-(ago-1)*60000),level_cm:cm,quality:'validated',
  source:'FIXTURE SINTÉTICA, SEM DADOS REAIS'});
 return {...hold,generated_at:stamp(now),mode:'operational',stale:false,
  source:{name:'FIXTURE SINTETICA',official_url:'https://example.org/fixture'},
  publication_allowed:true,staging:null,
  current:reading(10,272),history:[reading(40,270),reading(10,272)],
  health:{collector:'TEST',last_success_at_utc:stamp(now-20000),stale:false},
  ...args};
};
(async()=>{
 fs.mkdirSync(evidence,{recursive:true});
 const addr=await new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address())));
 const browser=await puppeteer.launch({headless:true,
  executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args:['--no-sandbox','--disable-background-networking','--disable-extensions','--no-first-run']});
 const page=await browser.newPage();
 const urls=[];
 page.on('request',req=>{urls.push(req.url())});
 const target='http://127.0.0.1:'+addr.port+'/';
 async function go(){
  await page.goto(target,{waitUntil:'domcontentloaded',timeout:20000});
  await page.waitForFunction(()=>document.querySelector('#data-status')?.textContent!=='Carregando dados públicos...', {timeout:10000});
  return page.evaluate(()=>({
    status:document.querySelector('#data-status').textContent,
    generated:document.querySelector('#generated-time').textContent,
    current:document.querySelector('#current-level').textContent,
    historical:document.querySelector('#historic-level').textContent,
    forecast:document.querySelector('#forecast-value').textContent,
    chart:!!document.querySelector('#chart svg'),
    tableRows:document.querySelectorAll('#history-rows tr').length,
    tableText:document.querySelector('#history-rows').textContent,
    calibration:[...document.querySelectorAll('.calibration dd')].map(n=>n.textContent),
    warning:document.querySelector('#demo-warning').textContent,
    footer:document.querySelector('#status-footer').textContent,
    chartSummary:document.querySelector('#chart-summary').textContent
  }));
 }
 try{
  await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
  let view=await go();
  check('snapshot B02 offline gera estado HOLD',()=>assert.match(view.status,/P-B02.*HOLD/));
  check('current vazio',()=>assert.equal(view.current,'—'));
  check('histórico de referência vazio',()=>assert.equal(view.historical,'—'));
  check('previsão não disponível',()=>assert.equal(view.forecast,'Indisponível'));
  check('sem SVG artificial',()=>assert.equal(view.chart,false));
  check('tabela vazia é legível',()=>assert.match(view.tableText,/Nenhuma medição/));
  check('todas equivalências A CALIBRAR',()=>assert.deepEqual(view.calibration,['A CALIBRAR','A CALIBRAR','A CALIBRAR']));
  check('geração é hora de snapshot, não sensor',()=>assert.match(view.generated,/Snapshot gerado:/));
  check('aviso demonstração visível',()=>assert.match(view.warning,/DEMONSTRAÇÃO/));
  check('nenhuma consulta de visitante a ANA/SACE',()=>assert.ok(urls.every(u=>u.startsWith('http://127.0.0.1:'))));
  await page.screenshot({path:path.join(evidence,'P-C01_B02_REV02_HOLD_desktop.png'),fullPage:true});
  await page.keyboard.press('Tab');
  const skip=await page.evaluate(()=>document.activeElement?.classList.contains('skip-link'));
  check('link pular para conteúdo recebe foco',()=>assert.equal(skip,true));
  await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  view=await go();
  const layout=await page.evaluate(()=>({vw:innerWidth,sw:document.documentElement.scrollWidth,
   buttons:[...document.querySelectorAll('[data-range]')].map(b=>({
    name:b.textContent.trim(),pressed:b.getAttribute('aria-pressed')})),
   live:document.querySelectorAll('[aria-live]').length}));
  check('mobile 390 sem scroll horizontal',()=>assert.ok(layout.sw<=layout.vw));
  check('seletor acessível 24h/48h/7d/30d',()=>assert.deepEqual(layout.buttons.map(b=>b.name),['24 h','48 h','7 dias','30 dias']));
  check('seleção inicial única',()=>assert.deepEqual(layout.buttons.map(b=>b.pressed),['true','false','false','false']));
  check('avisos aria-live presentes',()=>assert.ok(layout.live>=2));
  await page.screenshot({path:path.join(evidence,'P-C01_B02_REV02_HOLD_mobile390.png'),fullPage:true});
  await page.setViewport({width:320,height:700,deviceScaleFactor:1,isMobile:true});
  await go();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  check('mobile 320 sem scroll horizontal',()=>assert.ok(overflow<=1));
  await page.setViewport({width:1200,height:850,deviceScaleFactor:1,isMobile:false});
  await go();
  const session=await page.createCDPSession();
  await session.send('Accessibility.enable');
  const ax=await session.send('Accessibility.getFullAXTree');
  const simplified=ax.nodes.filter(n=>!n.ignored).map(n=>({role:n.role?.value,name:n.name?.value}));
  const roles=new Set(simplified.map(n=>n.role));
  check('árvore de acessibilidade expõe conteúdo principal',()=>assert.ok(roles.has('main')));
  check('árvore de acessibilidade expõe tabela',()=>assert.ok(roles.has('table')));
  check('árvore de acessibilidade expõe controles de período',()=>assert.ok(simplified.some(n=>n.role==='button'&&n.name?.includes('24 h'))));
  fs.writeFileSync(path.join(evidence,'P-C01_B02_REV02_AX_SUMMARY.json'),
    JSON.stringify({method:'Edge CDP Accessibility.getFullAXTree, não equivale a NVDA/VoiceOver real',
     controls:simplified.filter(n=>['main','table','button','status','heading'].includes(n.role))},null,2));
  await session.detach();
  override={status:404,body:'ausente'};
  view=await go();
  check('snapshot ausente HTTP404: indisponível',()=>assert.match(view.status,/HTTP 404/));
  check('erro 404 nunca mantém valor',()=>assert.equal(view.current,'—'));
  await page.screenshot({path:path.join(evidence,'P-C01_B02_REV02_HOLD_sem_snapshot.png'),fullPage:true});
  override={body:'{"schema":'};
  view=await go();
  check('JSON incompleto: indisponível',()=>assert.match(view.status,/Indisponível/));
  check('JSON inválido não desenha curva',()=>assert.equal(view.chart,false));
  override={body:JSON.stringify({...hold,schema:'monitor-rio-doce.snapshot.v2'})};
  view=await go();
  check('schema v2 bloqueado',()=>assert.match(view.status,/Schema incompatível/));
  override={status:503,body:'{"error":"Worker indisponível"}'};
  view=await go();
  check('HTTP503 bloqueado',()=>assert.match(view.status,/HTTP 503/));
  override={body:JSON.stringify(fixture({stale:true}))};
  view=await go();
  check('atraso global não publica nível atual',()=>assert.equal(view.current,'—'));
  override={body:JSON.stringify(fixture({history:[] ,current:null,publication_allowed:false}))};
  view=await go();
  check('HOLD explícito com histórico vazio',()=>assert.equal(view.chart,false));
  override={body:JSON.stringify(fixture({history:[fixture().current],current:null}))};
  view=await go();
  check('um único ponto não cria curva',()=>assert.equal(view.chart,false));
  check('um ponto aparece na tabela acessível',()=>assert.equal(view.tableRows,1));
  override={body:JSON.stringify(fixture())};
  view=await go();
  check('duas leituras sintéticas válidas geram SVG',()=>assert.equal(view.chart,true));
  check('duas leituras sintéticas geram duas linhas na tabela',()=>assert.equal(view.tableRows,2));
  for(const key of ['48h','7d','30d','24h']){
   await page.click('[data-range="'+key+'"]');
   const selected=await page.$eval('[data-range="'+key+'"]',e=>e.getAttribute('aria-pressed'));
   check('seletor '+key+' responde ao clique',()=>assert.equal(selected,'true'));
  }
  await page.evaluate(()=>{
    const note=document.createElement('div');note.setAttribute('role','note');
    note.textContent='TESTE SINTÉTICO: NÍVEIS FICTÍCIOS, NÃO SÃO MEDIÇÕES DO RIO';
    note.style.cssText='background:#7d1722;color:#fff;padding:16px;font:700 18px system-ui;text-align:center';
    document.body.prepend(note);
  });
  await page.screenshot({path:path.join(evidence,'P-C01_B02_REV02_FIXTURE_2PONTOS.png'),fullPage:true});
  fs.writeFileSync(path.join(evidence,'P-C01_B02_REV02_BROWSER_RESULTS.json'),
    JSON.stringify({source:'P-B02 snapshot.v1.json commit e3fd8cef; synthetic tests ONLY in browser override',
      tested_at:new Date().toISOString(),browser:'Edge headless / Puppeteer API',
      result_count:results.length,results},null,2));
  console.log('P_C01_B02_BROWSER '+results.length+'/'+results.length+' PASS');
 }finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(e=>{console.error('P_C01_B02_BROWSER_FAIL',e);process.exitCode=1;});
