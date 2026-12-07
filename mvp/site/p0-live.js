/* P0 · Integração do mockup programável aprovado com dados oficiais SGB/SACE.
 * Histórico oficial somente leitura; não calcula risco nem tendência.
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
const SAAE_OFFSET_CM=123;
const saaeCm=cm=>cm-SAAE_OFFSET_CM;
// Municipal thresholds and current SGB threshold validity are not authenticated.
 // Preserve the measurement; never infer an official warning from an estimated datum.
function paintBand(cm){
 const hero=document.querySelector('.hero'), label=$('reference-band'), official=$('sgb-reference');
 hero.removeAttribute('data-band');
 label.textContent='Classificação municipal indisponível';
 official.textContent=Number.isFinite(cm)?'SGB: medição disponível; classificação atual não verificada.':'SGB: sem leitura válida.';
}
const axisMeters=cm=>(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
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
 const method='Régua calculada: cota CPRM menos 1,23 m. Equivalência confirmada em cinco registros de 02/12/2026 (05:15–11:15); ainda não validada em cheias.';
 if(!Number.isFinite(levelCm))
  return {hero:'Sem estimativa',card:'—',type:'Cota CPRM indisponível',method};
 const equivalent='≈ '+meters(saaeCm(levelCm));
 return {hero:equivalent,card:equivalent,type:'Estimativa pela régua matemática',method};
}
function updateRefs(levelCm){
 const r=refFor(levelCm);
 $('reference-saae-level').textContent=r.hero;
 $('reference-saae-level').classList.toggle('unavailable',!Number.isFinite(levelCm));
 $('saae-card-level').textContent=r.card;
 $('saae-card-type').textContent=r.type;
 $('reference-saae-method').textContent=r.method;
 $('mobile-saae-method').textContent=r.method;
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
 paintBand(null);
}
function paintHero(data){
 if(!isValidSnapshot(data)){clearHero();return false}
 const r=data.reading;
 $('current-level').textContent=meters(r.level_cm);
 $('current-level').classList.remove('unavailable');
 $('reference-cprm-level').textContent=meters(r.level_cm);
 $('current-message').textContent='Medição oficial publicada em '+format(r.observed_at)+'.';
 $('status-pill').textContent=Date.now()-Date.parse(r.observed_at)>HOUR?'Leitura antiga':'Leitura publicada';
 $('measured-at').textContent=format(r.observed_at);
 $('source-name').textContent='SGB/SACE';
 const q=data.last_query;
 const status=q?.error_code==='CONFLICTING_REPUBLICATION'?'Republicação conflitante':
  ({published:'Publicação válida',unavailable:'Sem nova cota',source_error:'Falha na origem',invalid:'Consulta inválida'}[q?.status]||'Estado desconhecido');
 const time=(q&&goodTime(q.checked_at))?q.checked_at:data.checked_at;
 $('last-query-status').textContent=(q?.status?status+' · ':'')+format(time);
 $('top-updated').textContent=format(time);
 updateRefs(r.level_cm);
 paintBand(r.level_cm);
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
const windows={'24 h':24,'48 h':48,'7 dias':168,'30 dias':720};
let period='30 dias',requestId=0,lastHistory=null;
function svgNode(tag,attrs={},label){
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
 if(label!==undefined)el.textContent=label;
 return el;
}
function summary(values=[]){document.querySelectorAll('.history .summary-row b').forEach((el,i)=>el.textContent=values[i]??'—')}
function message(text){const p=document.createElement('p');p.textContent=text;$('history-chart').replaceChildren(p);summary()}
function renderHistory(data,hours,now){
 if(data?.schema!=='nivel-rdgv.history.v1'||data.source!=='SGB/SACE'||data.source_url!==SRC||data.station_code!=='56850000'||data.window_hours!==hours||!Array.isArray(data.points))throw Error('Contrato histórico inválido');
 const points=data.points.filter(p=>goodTime(p.observed_at)&&goodTime(p.checked_at)&&Date.parse(p.observed_at)>=now-hours*HOUR&&Date.parse(p.observed_at)<=now+300000&&Date.parse(p.observed_at)<=Date.parse(p.checked_at)&&Date.parse(p.checked_at)<=now+300000&&Number.isFinite(p.level_cm)&&p.level_cm>=0&&p.level_cm<=2000&&/^[a-f0-9]{64}$/i.test(p.evidence_sha256||'')).sort((a,b)=>Date.parse(a.observed_at)-Date.parse(b.observed_at));
 if(!points.length){message('Nenhuma medição oficial disponível.');$('period-note').textContent='SGB/SACE · sem medições válidas nesta janela.';return}
 lastHistory={data,hours,now};
 const first=points[0],last=points.at(-1),levels=points.map(p=>p.level_cm),min=Math.min(...levels),max=Math.max(...levels);
 const step=Math.max(10,Math.ceil((max-min+20)/40)*10),low=Math.floor((min-10)/step)*step,high=Math.max(low+4*step,Math.ceil((max+10)/step)*step),t0=Date.parse(first.observed_at),t1=Math.max(t0+1,Date.parse(last.observed_at));
 const chart=$('history-chart');
 const W=Math.max(240,Math.floor(chart.clientWidth||680)),H=Math.max(180,Math.floor(chart.clientHeight||286));
 const stackedDates=W<600;
 const L=94,R=W-8,T=42,B=H-(stackedDates?43:30),X=p=>L+(Date.parse(p.observed_at)-t0)/(t1-t0)*(R-L),Y=p=>B-(p.level_cm-low)/(high-low)*(B-T);
 const svg=svgNode('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'Cotas SACE em metros e escala SAAE estimada (CPRM menos 1,23 m), '+points.length+' medições, de '+format(first.observed_at)+' a '+format(last.observed_at)+'; lacunas preservadas.'});
 svg.appendChild(svgNode('text',{x:4,y:12,class:'chart-label'},'Nível (m)'));
 svg.appendChild(svgNode('text',{x:23,y:29,'text-anchor':'middle',class:'chart-label chart-saae chart-axis-title'},'SAAE'));
 svg.appendChild(svgNode('text',{x:68,y:29,'text-anchor':'middle',class:'chart-label chart-cprm chart-axis-title'},'CPRM'));
 // Linear grid only: no municipal or SGB threshold presented as current.
 for(let k=0;k<=4;k++){
  const cm=low+(high-low)*k/4,y=Y({level_cm:cm});
  svg.appendChild(svgNode('line',{x1:L,y1:y,x2:R,y2:y,stroke:'#d7e5f0','stroke-width':1}));
  svg.appendChild(svgNode('text',{x:23,y:y+4,'text-anchor':'middle',class:'chart-label chart-saae chart-axis-value'},axisMeters(saaeCm(cm))));
  svg.appendChild(svgNode('text',{x:68,y:y+4,'text-anchor':'middle',class:'chart-label chart-cprm chart-axis-value'},axisMeters(cm)));
 }
 const tickGroup=svgNode('g',{class:'chart-time-axis'});
 svg.appendChild(tickGroup);
 const dateFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:TIMEZONE,day:'2-digit',month:'2-digit'});
 const timeFmt=new Intl.DateTimeFormat('pt-BR',{timeZone:TIMEZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function paintTicks(count){
  tickGroup.replaceChildren();
  for(let i=0;i<=count;i++){
   const f=count?i/count:0,t=t0+(t1-t0)*f,x=L+(R-L)*f;
   const label=svgNode('text',{x,y:B+17,'text-anchor':i===0?'start':i===count?'end':'middle',class:'chart-label chart-time-tick','data-timestamp':new Date(t).toISOString()});
   if(stackedDates){
    label.appendChild(svgNode('tspan',{x,dy:0},dateFmt.format(t)));
    label.appendChild(svgNode('tspan',{x,dy:14},timeFmt.format(t)));
   }else label.textContent=format(t);
   tickGroup.appendChild(label);
  }
 }
 let ticks=points.length===1?0:Math.max(1,Math.min(3,Math.floor((R-L)/(stackedDates?58:150))));
 paintTicks(ticks);
 // Only observed segments; do not bridge gaps or infer risk.
 const path=[];
 let previous=null;
 for(const p of points){
  if(previous&&Date.parse(p.observed_at)-Date.parse(previous.observed_at)<=45*60000){
   path.push('M '+X(previous).toFixed(3)+' '+Y(previous).toFixed(3)+' L '+X(p).toFixed(3)+' '+Y(p).toFixed(3));
  }
  previous=p;
 }
 if(path.length)svg.appendChild(svgNode('path',{d:path.join(' '),fill:'none',stroke:'#0878bc','stroke-width':1.2,'stroke-linecap':'round','data-curve-band':'measurement'}));
 for(const p of points){const dot=svgNode('circle',{cx:X(p),cy:Y(p),r:points.length>200?0.55:1.5,fill:'#0878bc','data-observed-at':p.observed_at,'data-level-cm':p.level_cm});dot.appendChild(svgNode('title',{},format(p.observed_at)+' · CPRM '+meters(p.level_cm)+' · SAAE estimado '+meters(saaeCm(p.level_cm))));svg.appendChild(dot)}
 $('history-chart').replaceChildren(svg);
 // Measure rendered SVG labels, not estimated character widths.
 function labelsFit(){
  const boxes=[...tickGroup.children].map(el=>el.getBBox());
  return boxes.every((b,i)=>b.x>=0&&b.x+b.width<=W&&(!i||b.x>=boxes[i-1].x+boxes[i-1].width+5));
 }
 while(ticks>1&&!labelsFit())paintTicks(--ticks);
 summary([points.length>1?meters(last.level_cm-first.level_cm):'—',meters(max),meters(min),meters(levels.reduce((a,b)=>a+b,0)/levels.length)]);
 $('period-note').textContent='SGB/SACE · '+points.length+' medições · '+format(first.observed_at)+' a '+format(last.observed_at)+' (Brasília) · cobertura disponível; lacunas não interpoladas.';
}
async function loadHistory(next=period){
 period=next;lastHistory=null;const id=++requestId,hours=windows[period];
 for(const b of document.querySelectorAll('[data-period]'))b.setAttribute('aria-pressed',String(b.dataset.period===period));
 $('summary-title').textContent='Resumo do período ('+period+')';$('period-note').textContent='Consultando histórico oficial SGB/SACE…';message('Consultando histórico oficial…');
 try{if(window.__P0_OFFLINE)throw Error('Offline');const data=await readJSON('/api/history?hours='+hours);if(id===requestId)renderHistory(data,hours,Date.now())}
 catch{if(id===requestId){message('Histórico temporariamente indisponível.');$('period-note').textContent='SGB/SACE · histórico indisponível; nenhuma leitura estimada.'}}
}
const layoutQuery=window.matchMedia('(max-width: 690px)');
 const historySection=document.querySelector('.history'),left=document.querySelector('.left'),right=document.querySelector('.right'),hero=document.querySelector('.hero');
 function layoutHistory(){if(layoutQuery.matches)hero.after(historySection);else right.appendChild(historySection)}
 layoutHistory();layoutQuery.addEventListener('change',layoutHistory);
 if(window.ResizeObserver){let previousSize='';new ResizeObserver(()=>{const c=$('history-chart'),size=c.clientWidth+'x'+c.clientHeight;if(size===previousSize)return;previousSize=size;if(lastHistory)renderHistory(lastHistory.data,lastHistory.hours,lastHistory.now)}).observe($('history-chart'));}
 for(const b of document.querySelectorAll('[data-period]'))b.addEventListener('click',()=>loadHistory(b.dataset.period));
if(!window.__P0_OFFLINE)loadHistory();
else{message('Histórico não incluído na prévia offline.');$('period-note').textContent='Prévia offline · sem histórico integrado.'}
$('refresh').addEventListener('click',()=>{refresh();if(!window.__P0_OFFLINE)loadHistory()});
clearHero();clearStations();refresh();
if(!window.__P0_OFFLINE){
 // A coleta oficial segue independente no Worker. A página sincroniza quando volta ao foco.
 const checkOnReturn=()=>{
  if(document.visibilityState==='visible'&&Date.now()-lastRefreshStartedAt>=60*1000)refresh();
 };
 document.addEventListener('visibilitychange',checkOnReturn);
 window.addEventListener('focus',checkOnReturn);
 window.addEventListener('pageshow',event=>{if(event.persisted)checkOnReturn()});
 setInterval(()=>{if(document.visibilityState==='visible'){refresh();loadHistory()}},5*60*1000);
}
})();
