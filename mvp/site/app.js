(() => {
'use strict';
const $=id=>document.getElementById(id);
const ONE_MINUTE=60*1000;
const fmt=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(v));
function validReading(data){
 const r=data?.reading,now=Date.now();
 return data?.schema==='nivel-rdgv.publication.v1'&&data.station_code==='56850000'&&
 data.source==='SGB/SACE'&&data.source_url==='https://sace.sgb.gov.br/doce/'&&data.status==='published'&&r&&
 /^[a-f0-9]{64}$/i.test(r.evidence_sha256??'')&&
 r.publication_url==='https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr'&&
 Number.isFinite(r.level_cm)&&r.level_cm>=0&&r.level_cm<=2000&&
 typeof r.observed_at==='string'&&typeof data.checked_at==='string'&&
 Number.isFinite(Date.parse(r.observed_at))&&Number.isFinite(Date.parse(data.checked_at))&&
 Date.parse(r.observed_at)<=now+5*60000&&Date.parse(data.checked_at)<=now+5*60000&&
 Date.parse(r.observed_at)<=Date.parse(data.checked_at);
}
// Comparação exploratória com as equivalências publicadas em janeiro/2026.
 // Fora da faixa observada, não publicar uma cota SAAE calculada.
function updateReferenceLevels(levelCm){
 const cprm=$('reference-cprm-level'),saae=$('reference-saae-level'),method=$('reference-saae-method');
 const meters=cm=>(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
 if(!Number.isFinite(levelCm)||levelCm<0||levelCm>2000){
  cprm.textContent='Indisponível';saae.textContent='Sem estimativa';
  method.textContent='Não há medição direta do SAAE integrada.';return;
 }
 cprm.textContent=meters(levelCm);
 if(levelCm>=338&&levelCm<=365){
  saae.textContent='≈ '+meters(levelCm-144);
  method.textContent='Estimativa NIVEL RDGV (R01): CPRM − 1,44 m, baseada em equivalências publicadas em janeiro/2026. Não é leitura direta nem conversão oficial.';
 }else{
  saae.textContent='Sem estimativa';
  method.textContent='Sem leitura local disponível. A relação exploratória só foi comparada entre 3,38 m e 3,65 m na régua CPRM; não extrapolamos.';
 }
}
async function refresh(){
 $('refresh-message').textContent='Verificando a última medição publicada…';
 try{
  const response=await fetch('/api/snapshot',{cache:'no-store'});
  if(!response.ok)throw Error('Fonte indisponível');
  const data=await response.json();
  if(!validReading(data))throw Error('Sem medição publicada');
  const reading=data.reading;
  const ageMinutes=Math.max(0,Math.round((Date.now()-Date.parse(reading.observed_at))/60000));
  const old=ageMinutes>60;
  const days=Math.floor(ageMinutes/1440),hours=Math.floor(ageMinutes%1440/60),mins=ageMinutes%60;
  const ageLabel=days?days+'d '+hours+'h':hours?hours+'h '+mins+'min':mins+'min';
  $('current-level').classList.remove('unavailable');
  $('current-level').textContent=(reading.level_cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
  updateReferenceLevels(reading.level_cm);
  $('current-message').textContent='Última cota oficial publicada há '+ageLabel+(old?' (medição antiga).':'.')+' Não é previsão de inundação.';
  $('measured-at').textContent=fmt(reading.observed_at);
  $('source-name').textContent='SGB/SACE';
  const query=data.last_query;
  const lastQueryLabels={published:'Publicação válida',unavailable:'Sem nova cota',source_error:'Falha na origem',invalid:'Consulta inválida'};
  const queryLabel=query?.error_code==='CONFLICTING_REPUBLICATION'?'Republicação conflitante':(lastQueryLabels[query?.status]||'Estado desconhecido');
  $('last-query-status').textContent=query?.status?(queryLabel+(query.checked_at?' · '+fmt(query.checked_at):'')):'Não disponível';
  $('status-pill').textContent=old?'Leitura antiga':'Leitura publicada';
  $('status-pill').classList.toggle('ok',!old);
  $('refresh-message').textContent='Consulta realizada em '+fmt(new Date().toISOString())+'. Próxima verificação em 1 minuto.';
 }catch{
  updateReferenceLevels(null);
  $('current-level').textContent='Nível indisponível';
  $('current-level').classList.add('unavailable');
  $('current-message').textContent='Nível indisponível. Consulte o SGB/SACE.';
  $('measured-at').textContent='Não disponível';
  $('source-name').textContent='SGB/SACE';
  $('last-query-status').textContent='Não disponível';
  $('status-pill').textContent='Sem dado publicado';
  $('status-pill').classList.remove('ok');
  $('refresh-message').textContent='Nova tentativa de consulta em 1 minuto.';
 }
}

const HISTORY_NS='http://www.w3.org/2000/svg';
let selectedHistoryHours=24;
function elementSvg(tag,attributes={}){
 const el=document.createElementNS(HISTORY_NS,tag);
 for(const [name,value] of Object.entries(attributes))el.setAttribute(name,String(value));
 return el;
}
function renderHistory(payload){
 const container=$('history-chart'), table=$('history-rows'),info=$('history-info');
 container.replaceChildren();table.replaceChildren();
 const points=payload.points.filter(p=>Number.isFinite(p.level_cm)&&p.level_cm>=0&&p.level_cm<=2000&&
  typeof p.observed_at==='string'&&Number.isFinite(Date.parse(p.observed_at))&&
  /^[a-f0-9]{64}$/i.test(p.evidence_sha256??''));
 info.textContent=points.length+' medições oficiais na janela selecionada. Lacunas não são interpoladas.';
 for(const point of points.slice(-12).reverse()){
  const row=document.createElement('tr');
  for(const value of [fmt(point.observed_at),(point.level_cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m']){
   const cell=document.createElement('td');cell.textContent=value;row.appendChild(cell);
  }
  table.appendChild(row);
 }
 if(points.length<2){
  const p=document.createElement('p');p.textContent='A curva aparecerá após duas medições oficiais distintas nesta janela.';
  container.appendChild(p);return;
 }
 const w=760,h=270,left=62,right=22,top=20,bottom=46;
 const min=Math.min(...points.map(p=>p.level_cm)),max=Math.max(...points.map(p=>p.level_cm));
 const low=Math.max(0,min-10),high=max+10;
 const tMax=Date.now(),tMin=tMax-selectedHistoryHours*3600000;
 const X=p=>left+(Date.parse(p.observed_at)-tMin)/(tMax-tMin)*(w-left-right);
 const Y=p=>top+(high-p.level_cm)/(high-low)*(h-top-bottom);
 const svg=elementSvg('svg',{viewBox:'0 0 760 270',role:'img',
  'aria-label':'Curva de cotas oficiais do Rio Doce em Governador Valadares, com lacunas preservadas'});
 for(let i=0;i<=4;i++){
  const y=top+(h-top-bottom)*i/4;
  svg.appendChild(elementSvg('line',{x1:left,y1:y,x2:w-right,y2:y,stroke:'#d5e4eb'}));
  const label=elementSvg('text',{x:left-9,y:y+4,'text-anchor':'end','font-size':12,fill:'#58717b'});
  label.textContent=((high-(high-low)*i/4)/100).toFixed(2);svg.appendChild(label);
 }
 for(const [x,label] of [[left,selectedHistoryHours+' h atrás'],[w-right,'Agora']]){
  const t=elementSvg('text',{x,y:h-13,'text-anchor':x===left?'start':'end',
   'font-size':12,fill:'#58717b'});t.textContent=label;svg.appendChild(t);
 }
 let segment=[],previous=null;
 const flush=()=>{
  if(segment.length>1)svg.appendChild(elementSvg('polyline',{
    points:segment.join(' '),fill:'none',stroke:'#06678c','stroke-width':3,
    'stroke-linejoin':'round','stroke-linecap':'round'}));
  segment=[];
 };
 for(const p of points){
  if(previous&&Date.parse(p.observed_at)-Date.parse(previous.observed_at)>45*60000)flush();
  segment.push(X(p).toFixed(2)+','+Y(p).toFixed(2));
  svg.appendChild(elementSvg('circle',{cx:X(p),cy:Y(p),r:2.7,fill:'#06678c'}));
  previous=p;
 }
 flush();container.appendChild(svg);
}
async function loadHistory(hours=24){
 selectedHistoryHours=hours;
 for(const button of document.querySelectorAll('[data-history-hours]')){
  const active=Number(button.dataset.historyHours)===hours;
  button.setAttribute('aria-pressed',String(active));button.classList.toggle('active',active);
 }
 $('history-info').textContent='Consultando histórico oficial…';
 try{
  const response=await fetch('/api/history?hours='+hours,{cache:'no-store'});
  if(!response.ok)throw Error('Serviço indisponível');
  const data=await response.json();
  if(data.schema!=='nivel-rdgv.history.v1'||data.source!=='SGB/SACE'||
   data.station_code!=='56850000'||data.window_hours!==hours||!Array.isArray(data.points))
   throw Error('Histórico fora do contrato');
  // Impede que respostas antigas sobrescrevam a janela mais recente.
  if(selectedHistoryHours===hours)renderHistory(data);
 }catch{
  if(selectedHistoryHours===hours){
   $('history-info').textContent='Histórico temporariamente indisponível.';
   $('history-chart').replaceChildren();$('history-rows').replaceChildren();
  }
 }
}
for(const button of document.querySelectorAll('[data-history-hours]')){
 button.addEventListener('click',()=>loadHistory(Number(button.dataset.historyHours)));
}
// P1 permanece implementado, mas não consulta a API enquanto a seção estiver oculta em P0.
if (!$('history-info')?.closest?.('[hidden]')) loadHistory();

$('refresh').addEventListener('click',refresh);
refresh();setInterval(refresh,ONE_MINUTE);
})();