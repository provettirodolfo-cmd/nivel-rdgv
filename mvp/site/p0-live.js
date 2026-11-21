/* P0 · Integração do mockup programável aprovado com dados oficiais SGB/SACE.
 * Não calcula risco, tendência nem histórico. P1 permanece preservado no app.js.
 * Prévia offline lê exclusivamente os snapshots embutidos pelo gerador.
 */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const SRC='https://sace.sgb.gov.br/doce/';
const DWR=SRC+'dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
const IDS=[102,8501,153,151,152,8551,150,50];
const TIMEZONE='America/Sao_Paulo';
const HOUR=60*60*1000;
const format=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:TIMEZONE,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(v));
const meters=cm=>(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
const goodTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
function validatedReading(r,checkedAt=r?.checked_at,now=Date.now()){
 return r && typeof r==='object' && Number.isFinite(r.level_cm)&&r.level_cm>=0&&r.level_cm<=2000 &&
 /^[a-f0-9]{64}$/i.test(r.evidence_sha256||'') &&
 r.publication_url===DWR && goodTime(r.observed_at)&&goodTime(checkedAt)&&
 Date.parse(r.observed_at)<=Date.parse(checkedAt)&&Date.parse(checkedAt)<=now+5*60000&&Date.parse(r.observed_at)<=now+5*60000;
}
function isValidSnapshot(data){
 return data?.schema==='nivel-rdgv.publication.v1'&&data.source==='SGB/SACE'&&
 data.source_url===SRC&&data.station_code==='56850000'&&data.status==='published'&&
 goodTime(data.checked_at)&&Date.parse(data.checked_at)<=Date.now()+5*60000&&
 validatedReading(data.reading,data.checked_at);
}
function refFor(levelCm){
 if(!Number.isFinite(levelCm)||levelCm<338||levelCm>365)
  return {hero:'Sem estimativa',card:'—',type:'Sem estimativa válida fora da faixa R01',method:'Referencial SAI / SAAE: sem leitura local integrada. Regra exploratória R01 (CPRM/SGB − 1,44 m) somente entre 3,38 m e 3,65 m CPRM. Fora dessa faixa, sem estimativa. Não é conversão oficial.'};
 return {hero:'≈ '+meters(levelCm-144),card:'≈ '+meters(levelCm-144),
  type:'Referencial SAI / SAAE estimado R01, não oficial',
  method:'Referencial SAI / SAAE estimado (R01) ≈ CPRM/SGB medido − 1,44 m, somente para CPRM de 3,38 m a 3,65 m, conforme equivalências de janeiro/2026. É estimativa NIVEL RDGV, não leitura SAAE nem conversão oficial homologada.'};
}
function updateRefs(levelCm){
 const r=refFor(levelCm);
 $('reference-saae-level').textContent=r.hero;
 $('saae-card-level').textContent=r.card;
 $('saae-card-type').textContent=r.type;
 $('reference-saae-method').textContent=r.method;
}
function clearHero(){
 $('current-level').textContent='Indisponível';
 $('current-level').classList.add('unavailable');
 $('reference-cprm-level').textContent='Indisponível';
 $('current-message').textContent='Sem medição oficial publicada e validada.';
 $('status-pill').textContent='Sem leitura';
 $('measured-at').textContent='Não disponível';
 $('source-name').textContent='SGB/SACE';
 $('last-query-status').textContent='Não disponível';
 $('top-updated').textContent='Não disponível';
 updateRefs(null);
}
function paintHero(data){
 if(!isValidSnapshot(data)){clearHero();return false}
 const r=data.reading;
 const stale=(Date.now()-Date.parse(r.observed_at))>HOUR;
 $('current-level').textContent=meters(r.level_cm);
 $('current-level').classList.remove('unavailable');
 $('reference-cprm-level').textContent=meters(r.level_cm);
 $('current-message').textContent='Medição oficial publicada em '+format(r.observed_at)+(stale?' · leitura antiga.':' · última publicação válida.');
 $('status-pill').textContent=stale?'Medição antiga':'Leitura publicada';
 $('measured-at').textContent=format(r.observed_at);
 $('source-name').textContent='SGB/SACE';
 const q=data.last_query;
 const status=q?.error_code==='CONFLICTING_REPUBLICATION'?'Republicação conflitante':
  ({published:'Publicação válida',unavailable:'Sem nova cota',source_error:'Falha na origem',invalid:'Consulta inválida'}[q?.status]||'Estado desconhecido');
 const time=(q&&goodTime(q.checked_at))?q.checked_at:data.checked_at;
 $('last-query-status').textContent=(q?.status?status+' · ':'')+format(time);
 $('top-updated').textContent=format(time);
 updateRefs(r.level_cm);
 return true;
}
function clearStations(){
 for(const id of IDS){
  const g=document.querySelector('[data-station-id="'+id+'"]');
  g?.classList.add('no-reading');
  g?.classList.remove('reading-old');
  for(const el of document.querySelectorAll('[data-level-for="'+id+'"],[data-chip-level="'+id+'"]'))el.textContent='—';
  const clock=document.querySelector('[data-chip-time="'+id+'"]');
  if(clock)clock.textContent='Sem leitura validada';
 }
}
function paintStations(data){
 if(data?.schema!=='nivel-rdgv.stations.v1'||data.source!=='SGB/SACE'||data.source_url!==SRC||
    !Array.isArray(data.stations))throw Error('Contrato de estações inválido');
 clearStations();
 const seen=new Set();
 for(const station of data.stations){
  const id=station.id;
  if(!IDS.includes(id)||seen.has(id))continue;
  seen.add(id);
  const r=station.reading;
  const valid=(station.status==='published'||station.status==='older_publication')&&
    r?.source==='SGB/SACE'&&validatedReading(r);
  const g=document.querySelector('[data-station-id="'+id+'"]');
  if(!valid)continue;
  const old=(Date.now()-Date.parse(r.observed_at))>HOUR;
  g?.classList.remove('no-reading');
  g?.classList.toggle('reading-old',old);
  for(const el of document.querySelectorAll('[data-level-for="'+id+'"],[data-chip-level="'+id+'"]'))
   el.textContent=meters(r.level_cm);
  const clock=document.querySelector('[data-chip-time="'+id+'"]');
  if(clock)clock.textContent='Medição: '+format(r.observed_at)+(old?' · antiga':'');
 }
}
async function readJSON(url,embedded){
 if(window.__P0_OFFLINE){
  if(!embedded)throw Error('Snapshot de prévia offline ausente');
  return embedded;
 }
 const response=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
let running=false;
let lastRefreshStartedAt=0;
async function refresh(){
 if(running)return;
 running=true;
 lastRefreshStartedAt=Date.now();
 $('refresh-message').textContent='Verificando publicações oficiais…';
 const [snap,stations]=await Promise.allSettled([
  readJSON('/api/snapshot',window.__P0_SNAPSHOT),
  readJSON('/api/stations',window.__P0_STATIONS)
 ]);
 if(snap.status==='fulfilled')paintHero(snap.value);else clearHero();
 if(stations.status==='fulfilled'){try{paintStations(stations.value)}catch{clearStations()}}else clearStations();
 $('refresh-message').textContent=window.__P0_OFFLINE
   ?'Prévia offline · dados congelados em '+format(window.__P0_FROZEN_AT)+' · sem coleta automática.'
   :'Painel consultado em '+format(new Date().toISOString())+' · medição original pode ser anterior.';
 running=false;
}
// O filtro P0 muda apenas a janela visual. O histórico real só é conectado em P1.
for(const b of document.querySelectorAll('[data-period]')){
 b.addEventListener('click',()=>{
  for(const x of document.querySelectorAll('[data-period]'))x.setAttribute('aria-pressed',String(x===b));
  $('summary-title').textContent='Resumo do período ('+b.dataset.period+')';
  $('period-note').textContent='Janela visual selecionada: '+b.dataset.period+'. Histórico oficial será integrado em P1.';
 });
}
$('refresh').addEventListener('click',refresh);
clearHero();clearStations();refresh();
if(!window.__P0_OFFLINE){
 // A coleta oficial segue independente no Worker. A página sincroniza quando volta ao foco.
 const checkOnReturn=()=>{
  if(document.visibilityState==='visible'&&Date.now()-lastRefreshStartedAt>=60*1000)refresh();
 };
 document.addEventListener('visibilitychange',checkOnReturn);
 window.addEventListener('focus',checkOnReturn);
 window.addEventListener('pageshow',event=>{if(event.persisted)checkOnReturn()});
 setInterval(()=>{if(document.visibilityState==='visible')refresh()},5*60*1000);
}
})();
