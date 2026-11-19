/* P0: gera HTML autocontido usando snapshot oficial congelado; sem cron, deploy ou escrita. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
(async()=>{
 const out=process.argv[2];
 if(!out)throw Error('Uso: node mvp/p0-build-preview.cjs <destino.html>');
 const root=path.join(__dirname,'site');
 const read=name=>fs.readFileSync(path.join(root,name),'utf8');
 const original=read('index.html');
 const css=read('style.css')+'\n'+read('p0.css');
 let js=read('app.js');
 const mapJs=read('p0-dashboard.js');
 const api='https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev';
 const [snapshotReply,stationsReply]=await Promise.all([
  fetch(api+'/api/snapshot',{headers:{Accept:'application/json'}}),
  fetch(api+'/api/stations',{headers:{Accept:'application/json'}})
 ]);
 assert.equal(snapshotReply.status,200,'Snapshot oficial deve responder HTTP 200');
 assert.equal(stationsReply.status,200,'Oito estações devem responder HTTP 200');
 const payload=await snapshotReply.json(),stations=await stationsReply.json();
 assert.equal(payload.schema,'nivel-rdgv.publication.v1');assert.equal(payload.station_code,'56850000');
 assert.equal(payload.source,'SGB/SACE');assert.equal(payload.source_url,'https://sace.sgb.gov.br/doce/');
 assert.equal(stations.schema,'nivel-rdgv.stations.v1');assert.equal(stations.source,'SGB/SACE');
 assert.equal(stations.source_url,'https://sace.sgb.gov.br/doce/');
 assert.equal(stations.stations.length,8,'A prévia deve conter oito estações reais');
 const frozenAt=new Date().toISOString();
 const inBrt=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(v));
 const oldSuccess="  $('refresh-message').textContent='Consulta realizada em '+fmt(new Date().toISOString())+'. Próxima em 15 minutos.';";
 const newSuccess="  $('refresh-message').textContent='Prévia local: snapshot congelado em '+fmt(window.__P0_FROZEN_AT)+'. Não há consultas automáticas.';";
 assert.ok(js.includes(oldSuccess),'Mensagem original de consulta não encontrada');
 js=js.replace(oldSuccess,newSuccess);
 assert.ok(js.includes('refresh();setInterval(refresh,FIFTEEN_MIN);'),'Timer original não encontrado');
 js=js.replace('refresh();setInterval(refresh,FIFTEEN_MIN);','refresh();');
 const embedded=JSON.stringify(payload).replaceAll('<','\\u003c');
 const embeddedStations=JSON.stringify(stations).replaceAll('<','\\u003c');
 const setup='<script>window.__P0_FROZEN_AT='+JSON.stringify(frozenAt)+';window.__P0_STATIONS='+embeddedStations+';'+
  'const __P0_SNAPSHOT='+embedded+';'+
  "window.fetch=async function(input){if(String(input)==='/api/snapshot')return new Response(JSON.stringify(__P0_SNAPSHOT),{status:200,headers:{'Content-Type':'application/json'}});throw Error('API desativada na previa offline')};</script>";
 const banner='<div class="p0-banner" role="note"><strong>P0 · PRÉVIA PARA REVISÃO</strong><span>Arquivo offline. Layout ainda não publicado. Dados SGB/SACE congelados em '+inBrt(frozenAt)+'.</span></div>';
 const localStyle='<style>.p0-banner{background:#fff1cb;color:#654c16;padding:10px max(16px,calc((100% - 1180px)/2));display:flex;gap:18px;flex-wrap:wrap;align-items:center;justify-content:space-between;font:600 12px system-ui,sans-serif}.p0-banner strong{letter-spacing:.08em}.p0-banner span{font-weight:500}</style>';
 let html=original.replace('<link rel="stylesheet" href="./style.css">\n  <link rel="stylesheet" href="./p0.css">','<style>'+css+'</style>'+localStyle)
  .replace('<script src="./app.js" defer></script>\n  <script src="./p0-dashboard.js" defer></script>','')
  .replace('<body class="p0">','<body class="p0">\n'+banner)
  .replaceAll('href="./estacoes.html"','href="'+api+'/estacoes.html" target="_blank" rel="noopener noreferrer"')
  .replace('Consultar novamente <span aria-hidden="true">↻</span>','Reexibir snapshot <span aria-hidden="true">↻</span>')
  .replace('</body>',setup+'\n<script>'+js+'</script>\n<script>'+mapJs+'</script>\n</body>');
 assert.ok(html.includes('window.__P0_STATIONS')&&html.includes('p0-banner'));
 assert.ok(!html.includes('src="./app.js"')&&!html.includes('href="./p0.css"'));
 fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,html,'utf8');
 console.log(JSON.stringify({output:out,sha256:crypto.createHash('sha256').update(html).digest('hex'),bytes:Buffer.byteLength(html),frozen_at:frozenAt,measurement_at:payload.reading?.observed_at,stations:stations.stations.length}));
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
