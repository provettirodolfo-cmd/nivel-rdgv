/* Empacota o P0 aprovado em HTML autocontido sem serviços externos, cron ou escrita D1. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
(async()=>{
 const out=process.argv[2];
 if(!out)throw Error('Uso: node mvp/p0-build-preview.cjs <destino.html>');
 const root=path.join(__dirname,'site');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'p0.css'),'utf8');
 const js=fs.readFileSync(path.join(root,'p0-live.js'),'utf8');
 const api='https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev';
 const [a,b]=await Promise.all([fetch(api+'/api/snapshot'),fetch(api+'/api/stations')]);
 assert.equal(a.status,200,'API snapshot deve responder 200');
 assert.equal(b.status,200,'API estações deve responder 200');
 const snapshot=await a.json(),stations=await b.json();
 assert.equal(snapshot.schema,'nivel-rdgv.publication.v1');
 assert.equal(snapshot.station_code,'56850000');
 assert.equal(snapshot.source,'SGB/SACE');
 assert.equal(snapshot.source_url,'https://sace.sgb.gov.br/doce/');
 assert.equal(stations.schema,'nivel-rdgv.stations.v1');
 assert.equal(stations.source,'SGB/SACE');
 assert.equal(stations.source_url,'https://sace.sgb.gov.br/doce/');
 assert.equal(stations.stations?.length,8);
 const frozenAt=new Date().toISOString();
 const frozenTime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(frozenAt));
 const payload=x=>JSON.stringify(x).replaceAll('<','\\u003c');
 const inject='<script>window.__P0_OFFLINE=true;window.__P0_FROZEN_AT='+payload(frozenAt)+
  ';window.__P0_SNAPSHOT='+payload(snapshot)+';window.__P0_STATIONS='+payload(stations)+';</script>';
 const banner='<div class="preview-note" role="note"><b>P0 · PRÉVIA PRIVADA EM HTML</b> · Dados oficiais congelados em '+frozenTime+
   ' · Sem consultas automáticas, sem publicação deste layout na produção</div>';
 const result=html.replace('<link rel="stylesheet" href="./p0.css">','<style>'+css+'</style>')
  .replace('<script defer src="./p0-live.js"></script>','')
  .replace('<body>','<body>\n'+banner+'\n'+inject)
  .replace('</body>','<script>'+js+'</script>\n</body>');
 assert.ok(result.includes('window.__P0_OFFLINE=true'));
 assert.ok(!result.includes('src="./p0-live.js"')&&!result.includes('href="./p0.css"'));
 fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,result,'utf8');
 const info={output:out,bytes:Buffer.byteLength(result),sha256:crypto.createHash('sha256').update(result).digest('hex'),
  frozen_at:frozenAt,stations:stations.stations.length,measurement_at:snapshot.reading?.observed_at,readings:stations.stations.filter(x=>x.reading).length};
 console.log(JSON.stringify(info));
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
