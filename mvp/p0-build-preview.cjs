/* Gera HTML autocontido P0 para revisão local. Sem deploy, cron ou escrita em D1. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
(async()=>{
 const out=process.argv[2];
 if(!out)throw Error('Uso: node mvp/p0-build-preview.cjs <destino.html>');
 const root=path.join(__dirname,'site');
 const original=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
 let js=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const api='https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/api/snapshot';
 const res=await fetch(api,{headers:{'Accept':'application/json'}});
 assert.equal(res.status,200,'API oficial do dashboard não respondeu HTTP 200');
 const payload=await res.json();
 assert.equal(payload.schema,'nivel-rdgv.publication.v1');
 assert.equal(payload.station_code,'56850000');
 assert.equal(payload.source,'SGB/SACE');
 assert.equal(payload.source_url,'https://sace.sgb.gov.br/doce/');
 const frozenAt=new Date().toISOString();
 const inBrt=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(v));
 const oldSuccess="  $('refresh-message').textContent='Consulta realizada em '+fmt(new Date().toISOString())+'. Próxima em 15 minutos.';";
 const newSuccess="  $('refresh-message').textContent='Prévia local: snapshot congelado em '+fmt(window.__P0_FROZEN_AT)+'. Não há consultas automáticas.';";
 assert.ok(js.includes(oldSuccess),'Mensagem de consulta atual não encontrada');
 js=js.replace(oldSuccess,newSuccess);
 assert.ok(js.includes('refresh();setInterval(refresh,FIFTEEN_MIN);'),'Timer atual não encontrado');
 js=js.replace('refresh();setInterval(refresh,FIFTEEN_MIN);','refresh();');
 // A versão offline responde exclusivamente com o snapshot recebido; não chama API nem cria dados.
 const embedded=JSON.stringify(payload).replaceAll('<','\\u003c');
 const setup="<script>window.__P0_FROZEN_AT="+JSON.stringify(frozenAt)+";"+
   "const __P0_SNAPSHOT="+embedded+";"+
   "window.fetch=async function(input){if(String(input)==='/api/snapshot')return new Response(JSON.stringify(__P0_SNAPSHOT),{status:200,headers:{'Content-Type':'application/json'}});throw Error('API desativada na previa offline')};</script>";
 const banner='<div class="p0-banner" role="note"><strong>P0 · PRÉVIA PARA REVISÃO</strong><span>Arquivo offline. Layout ainda não publicado. Dados SGB/SACE congelados em '+inBrt(frozenAt)+'.</span></div>';
 const localStyle='<style>.p0-banner{background:#fff1cb;color:#654c16;padding:10px max(16px,calc((100% - 1180px)/2));display:flex;gap:18px;flex-wrap:wrap;align-items:center;justify-content:space-between;font:600 12px system-ui,sans-serif}.p0-banner strong{letter-spacing:.08em}.p0-banner span{font-weight:500}</style>';
 let html=original.replace('<link rel="stylesheet" href="./style.css">','<style>'+css+'</style>'+localStyle)
   .replace('<script src="./app.js" defer></script>','')
   .replace('<body>','<body>\n'+banner)
   .replaceAll('href="./estacoes.html"','href="https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev/estacoes.html" target="_blank" rel="noopener noreferrer"')
   .replace('Consultar novamente <span aria-hidden="true">↻</span>','Reexibir snapshot <span aria-hidden="true">↻</span>')
   .replace('</body>',setup+'\n<script>'+js+'</script>\n</body>');
 assert.ok(html.includes('window.__P0_FROZEN_AT')&&html.includes('p0-banner'));
 fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.writeFileSync(out,html,'utf8');
 const hash=crypto.createHash('sha256').update(html).digest('hex');
 console.log(JSON.stringify({output:out,sha256:hash,bytes:Buffer.byteLength(html),
  frozen_at:frozenAt,measurement_at:payload.reading?.observed_at,level_cm:payload.reading?.level_cm}));
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
