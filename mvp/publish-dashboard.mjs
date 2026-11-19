#!/usr/bin/env node
/**
 * Publica APENAS o dashboard. Nao ativa inscricoes, boletins nem e-mails.
 * Execucao: node mvp/publish-dashboard.mjs --dry-run
 *           node mvp/publish-dashboard.mjs --publish  (apos wrangler login)
 * Uma publicacao nova precisa da conta Cloudflare autenticada.
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=dirname(fileURLToPath(import.meta.url));
const configPath=join(root,'wrangler.jsonc');
const generatedFile='wrangler.dashboard.local.json';
const generatedPath=join(root,generatedFile);
const dbName='nivel-rdgv-dashboard';
const workerName='nivel-rdgv-dashboard';
const args=process.argv.slice(2);
if(args.length!==1 || !['--dry-run','--publish'].includes(args[0])){
  console.error('Uso: node mvp/publish-dashboard.mjs --dry-run | --publish');
  process.exit(2);
}
const base=JSON.parse(readFileSync(configPath,'utf8'));
if(base?.main!=='worker.mjs'||base?.assets?.directory!=='./site'||
   base?.d1_databases?.[0]?.binding!=='DB'){
  throw Error('Config base inesperada; nenhuma publicacao realizada');
}
const build=id=>{
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||
      /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(id)){
    throw Error('Identificador D1 remoto invalido');
  }
  return {...base,name:workerName,workers_dev:true,preview_urls:false,
    triggers:{crons:['*/15 * * * *']},
    d1_databases:[{binding:'DB',database_name:dbName,database_id:id,
      migrations_dir:'migrations'}],
    vars:{COLLECTION_ENABLED:'true',SUBSCRIPTIONS_ENABLED:'false',DELIVERY_ENABLED:'false'}};
};
if(args[0]==='--dry-run'){
  const cfg=build('12345678-1234-1234-1234-123456789abc');
  if(cfg.triggers.crons[0]!=='*/15 * * * *'||cfg.vars.COLLECTION_ENABLED!=='true'||
     cfg.vars.DELIVERY_ENABLED!=='false'||cfg.vars.SUBSCRIPTIONS_ENABLED!=='false'||
     !cfg.workers_dev||cfg.d1_databases.length!==1)throw Error('Preflight falhou');
  console.log('DRY_RUN_OK: configuracao publica de oito estacoes, coleta a cada 15 minutos, inscricoes e entregas desativadas.');
  console.log('Nenhum recurso Cloudflare alterado e nenhum arquivo gerado.');
  process.exit(0);
}
function wrangler(...argv){
  const cmd=process.platform==='win32'?'npx.cmd':'npx';
  const result=spawnSync(cmd,['--yes','wrangler@4',...argv],
    {cwd:root,encoding:'utf8',shell:process.platform==='win32',timeout:180000});
  const output=[result.stdout,result.stderr].filter(Boolean).join('\n');
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Wrangler falhou em '+argv.slice(0,2).join(' ')+'\n'+output.slice(-1600));
  return output;
}
const auth=wrangler('whoami');
if(/not authenticated|please run.*login/i.test(auth)||
   !/account|logged in|api token/i.test(auth)){
  throw Error('Cloudflare nao autenticado. Execute npx wrangler login na propria maquina; nao envie credenciais.');
}
const jsonList=()=>JSON.parse(wrangler('d1','list','--json').trim());
const candidates=jsonList().filter(db=>db.name===dbName);
if(candidates.length>1)throw Error('Nome D1 ambiguo, publicacao interrompida');
if(candidates.length===0){
  console.log('Criando D1 exclusivo do dashboard...');
  wrangler('d1','create',dbName);
}
const confirmed=jsonList().filter(db=>db.name===dbName);
if(confirmed.length!==1)throw Error('D1 nao localizado apos provisionamento');
const dbId=confirmed[0].uuid??confirmed[0].id??confirmed[0].database_id;
const config=build(String(dbId??''));
writeFileSync(generatedPath,JSON.stringify(config,null,2)+'\n',{mode:0o600});
console.log('D1 confirmado. Aplicando migrations remotas do projeto...');
wrangler('d1','migrations','apply','DB','--remote','--config',generatedFile);
console.log('Publicando Worker, assets e cron de 15 minutos...');
const deployed=wrangler('deploy','--config',generatedFile);
const urls=[...deployed.matchAll(/https:\/\/[^\s<>"']+\.workers\.dev\b/gi)].map(m=>m[0]);
const url=urls.at(-1);
if(!url){
  console.log(deployed.slice(-1500));
  throw Error('Deploy executado, mas URL publica nao identificada; verificar no Cloudflare.');
}
const response=await fetch(url+'/api/stations',{signal:AbortSignal.timeout(15000)});
if(!response.ok)throw Error('Deploy acessivel mas /api/stations retornou '+response.status);
const stations=await response.json();
if(stations.schema!=='nivel-rdgv.stations.v1'||
   stations.source!=='SGB/SACE'||stations.stations?.length!==8){
  throw Error('API publica sem contrato de oito estacoes');
}
const snapshotResponse=await fetch(url+'/api/snapshot',{signal:AbortSignal.timeout(15000)});
if(!snapshotResponse.ok)throw Error('API /api/snapshot respondeu '+snapshotResponse.status);
const snapshot=await snapshotResponse.json();
if(snapshot.schema!=='nivel-rdgv.publication.v1')throw Error('Snapshot publico fora do contrato');
const count=stations.stations.filter(s=>s.reading!==null).length;
console.log(JSON.stringify({status:'PUBLICADO_AGUARDANDO_COMPROVACAO_DO_CRON',
  url,stations:8,readings_present:count,cron:'*/15 * * * *',
  note:'O primeiro ciclo agendado e as cotas oficiais devem ser verificados na URL apos a propagacao do cron.'},null,2));
