/* P0 visual: mapa operacional com oito estações reais, sem inventar valores nem ativar P1. */
(() => {
'use strict';
const $=id=>document.getElementById(id);
const SOURCE='https://sace.sgb.gov.br/doce/';
const IDS=new Set([102,8551,150,8501,153,151,152,50]);
const NAMES=new Map([[102,'Ponte Nova'],[8551,'Cachoeira dos Óculos'],[150,'Belo Oriente'],[8501,'Rio Piracicaba'],[153,'Nova Era Telemétrica'],[151,'Mário de Carvalho'],[152,'Naque Velho'],[50,'Governador Valadares']]);
const formatMeters=cm=>(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
const formatClock=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
function readingIsValid(s, now=Date.now()){
 const r=s?.reading;
 return r && IDS.has(s.id) && r.source==='SGB/SACE' &&
  r.publication_url==='https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr' &&
  Number.isFinite(r.level_cm)&&r.level_cm>=0&&r.level_cm<=2000&&
  /^[a-f0-9]{64}$/i.test(r.evidence_sha256||'')&&
  typeof r.observed_at==='string'&&typeof r.checked_at==='string'&&
  Number.isFinite(Date.parse(r.observed_at))&&Number.isFinite(Date.parse(r.checked_at))&&
  Date.parse(r.observed_at)<=Date.parse(r.checked_at)&&Date.parse(r.checked_at)<=now+5*60000 &&
  Date.parse(r.observed_at)<=now+5*60000;
}
function renderStations(payload){
 if(payload?.schema!=='nivel-rdgv.stations.v1'||payload.source!=='SGB/SACE'||payload.source_url!==SOURCE||!Array.isArray(payload.stations))throw Error('Contrato inválido da API de estações');
 const seen=new Set();
 const list=$('stations-mobile-list');list.replaceChildren();
 let count=0,older=0;
 for(const s of payload.stations){
  if(!IDS.has(s.id)||seen.has(s.id))continue;seen.add(s.id);
  const node=document.querySelector('[data-station-id="'+s.id+'"]');
  const level=document.querySelector('[data-level-for="'+s.id+'"]');
  const valid=readingIsValid(s);
  const isOld=valid&&(Date.now()-Date.parse(s.reading.observed_at)>60*60000);
  if(valid){count++;if(isOld)older++}
  if(node){node.classList.toggle('is-old',!!isOld);node.classList.toggle('is-empty',!valid)}
  if(level)level.textContent=valid?formatMeters(s.reading.level_cm):'Sem leitura';
  const item=document.createElement('div');
  const name=document.createElement('b'),value=document.createElement('span'),clock=document.createElement('small');
  name.textContent=NAMES.get(s.id); value.textContent=valid?formatMeters(s.reading.level_cm):'Indisponível';
  clock.textContent=valid?'Medição: '+formatClock(s.reading.observed_at)+(isOld?' · antiga':''):'Sem leitura validada';
  item.append(name,value,clock);list.appendChild(item);
 }
 $('stations-status').textContent=count+'/8 estações com leitura válida'+(older?' · '+older+' antigas':'');
}
async function loadStations(){
 try{
  const data=window.__P0_STATIONS || await (async()=>{
   const response=await fetch('/api/stations',{cache:'no-store'});
   if(!response.ok)throw Error('API de estações indisponível');
   return response.json();
  })();
  renderStations(data);
 }catch{
  $('stations-status').textContent='Estações indisponíveis. Consulte o SGB/SACE.';
  for(const level of document.querySelectorAll('[data-level-for]'))level.textContent='Sem leitura';
  for(const node of document.querySelectorAll('[data-station-id]'))node.classList.add('is-empty');
 }
}
function syncRulers(){
 const level=$('reference-saae-level').textContent;
 $('saae-card-level').textContent=level;
 $('saae-card-type').textContent=level.startsWith('≈')?'Estimativa exploratória R01, não oficial':'Sem leitura local integrada';
}
function syncTopTime(){
 const source=$('last-query-status').textContent;
 const marker=' · ';
 $('top-updated').textContent=source.includes(marker)?source.split(marker).slice(1).join(marker):'Não disponível';
}
const saaeObserver=new MutationObserver(syncRulers);
saaeObserver.observe($('reference-saae-level'),{childList:true,characterData:true,subtree:true});
const timeObserver=new MutationObserver(syncTopTime);
timeObserver.observe($('last-query-status'),{childList:true,characterData:true,subtree:true});
for(const button of document.querySelectorAll('[data-p0-hours]')){
 button.addEventListener('click',()=>{
  for(const other of document.querySelectorAll('[data-p0-hours]')){
   const active=other===button;other.classList.toggle('active',active);other.setAttribute('aria-pressed',String(active));
  }
  $('history-preview-info').textContent='Janela de '+button.textContent.trim()+' selecionada. Sem histórico de produção habilitado em P0.';
 });
}
syncRulers();syncTopTime();loadStations();
// O preview autocontido é congelado; não consulta nem progride dados no tempo.
if(!window.__P0_FROZEN_AT)setInterval(loadStations,15*60*1000);
})();