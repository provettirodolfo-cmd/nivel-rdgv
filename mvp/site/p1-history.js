/* T06 | P1: curvas de medições SGB/SACE reais no dashboard P0.
 * Somente leitura: nunca calcula cotas, interpola falhas ou altera o coletor.
 */
(()=>{
'use strict';
const root=document.querySelector('section.history');
if(!root||window.__P0_OFFLINE)return;
const chart=root.querySelector('.chart svg');
const empty=root.querySelector('.chart-empty');
const note=document.getElementById('period-note');
const title=document.getElementById('summary-title');
const summary=[...root.querySelectorAll('.summary-row b')];
const buttons=[...root.querySelectorAll('[data-period]')];
const ns='http://www.w3.org/2000/svg';
const ranges=new Map([['24 h',24],['48 h',48],['7 dias',168],['30 dias',720]]);
const fmtCm=cm=>(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m';
const fmtTime=t=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(t));
let selected=24,requestId=0;
function node(tag,attrs={},text){
 const el=document.createElementNS(ns,tag);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
 if(text!==undefined)el.textContent=String(text);
 return el;
}
function clear(message,details=''){
 chart.replaceChildren();
 chart.setAttribute('aria-label',message);
 empty.hidden=false;
 empty.querySelector('strong').textContent=message;
 empty.querySelector('small').textContent=details||'Sem medições sintéticas ou interpolação.';
 summary.forEach(el=>el.textContent='—');
 note.textContent=details||message;
}
function normalize(data,hours){
 if(data?.schema!=='nivel-rdgv.history.v1'||data.station_code!=='56850000'||
    data.source!=='SGB/SACE'||data.window_hours!==hours||!Array.isArray(data.points))
  throw new Error('Contrato histórico inválido');
 const now=Date.now(),byTime=new Map();
 for(const p of data.points){
  const t=Date.parse(p?.observed_at);
  if(!Number.isFinite(t)||t>now+5*60000||
     !Number.isFinite(p?.level_cm)||p.level_cm<0||p.level_cm>2000)continue;
  // Última versão válida por horário, sem interpolar, apenas visualização.
  const previous=byTime.get(t);
  if(!previous||Date.parse(p.checked_at||0)>=Date.parse(previous.checked_at||0))
   byTime.set(t,{t,cm:p.level_cm,checked_at:p.checked_at||null});
 }
 return [...byTime.values()].sort((a,b)=>a.t-b.t);
}
function draw(points,hours){
 if(!points.length){clear('Sem medições no período','A API não retornou pontos oficiais para esta janela.');return}
 const w=680,h=286,left=68,right=18,top=24,bottom=241;
 const values=points.map(p=>p.cm),lowest=Math.min(...values),highest=Math.max(...values);
 const mean=values.reduce((a,b)=>a+b,0)/values.length;
 const lo=Math.max(0,lowest-Math.max(4,(highest-lowest)*0.13));
 const hi=highest+Math.max(4,(highest-lowest)*0.13);
 const end=Date.now(),start=end-hours*3600000;
 const x=t=>left+(Math.max(start,Math.min(end,t))-start)/(end-start)*(w-left-right);
 const y=cm=>bottom-(cm-lo)/(hi-lo)*(bottom-top);
 const nodes=[];
 for(let i=0;i<5;i++){
  const yy=top+i*(bottom-top)/4;
  nodes.push(node('line',{x1:left,y1:yy,x2:w-right,y2:yy,stroke:'#d7e5f0','stroke-width':1}));
  const cm=hi-i*(hi-lo)/4;
  nodes.push(node('text',{x:4,y:yy+4,fill:'#446283','font-size':12},fmtCm(cm)));
 }
 nodes.push(node('line',{x1:left,y1:top,x2:left,y2:bottom,stroke:'#93b6cc'}));
 nodes.push(node('text',{x:left,y:268,fill:'#446283','font-size':12},fmtTime(start)));
 nodes.push(node('text',{x:w-right,y:268,fill:'#446283','font-size':12,'text-anchor':'end'},fmtTime(end)));
 const maxGap=45*60000;
 let segment=[],gaps=0;
 const flush=()=>{
  if(!segment.length)return;
  if(segment.length===1){
   const p=segment[0];nodes.push(node('circle',{cx:x(p.t),cy:y(p.cm),r:3,fill:'#06678c'}));
  }else nodes.push(node('polyline',{points:segment.map(p=>x(p.t).toFixed(1)+','+y(p.cm).toFixed(1)).join(' '),
   fill:'none',stroke:'#06678c','stroke-width':2.7,'stroke-linecap':'round','stroke-linejoin':'round'}));
  segment=[];
 };
 for(const p of points){
  if(segment.length&&p.t-segment[segment.length-1].t>maxGap){flush();gaps++}
  segment.push(p);
 }
 flush();
 // Marcadores amostrados só para desempenho, linhas mantêm todos os pontos reais.
 const stride=Math.max(1,Math.ceil(points.length/140));
 for(let i=0;i<points.length;i+=stride){
  const p=points[i];
  const c=node('circle',{cx:x(p.t),cy:y(p.cm),r:2.6,fill:'#06678c'});
  c.appendChild(node('title',{},fmtTime(p.t)+' • '+fmtCm(p.cm)));
  nodes.push(c);
 }
 const desc=points.length+' medições oficiais SGB/SACE; mínimo '+fmtCm(lowest)+', máximo '+fmtCm(highest)+'.';
 chart.replaceChildren(...nodes);
 chart.setAttribute('role','img');
 chart.setAttribute('aria-label',desc+' Lacunas não interpoladas.');
 empty.hidden=true;
 summary[0].textContent=((points.at(-1).cm-points[0].cm)>=0?'+':'')+fmtCm(points.at(-1).cm-points[0].cm);
 summary[1].textContent=fmtCm(highest);
 summary[2].textContent=fmtCm(lowest);
 summary[3].textContent=fmtCm(mean);
 const incomplete=points.at(-1).t-points[0].t<hours*3600000*0.8;
 note.textContent=points.length+' medições oficiais entre '+fmtTime(points[0].t)+' e '+fmtTime(points.at(-1).t)+
  '. '+(incomplete?'Janela incompleta: a fonte pública não cobre todo o período. ':'')+
  (gaps?gaps+' lacuna(s) visíveis, sem interpolação.':'Sem lacunas superiores a 45 minutos entre pontos.');
}
async function load(hours=selected){
 selected=hours;
 const id=++requestId;
 const label=[...ranges].find(([,v])=>v===hours)?.[0]||'24 h';
 for(const b of buttons)b.setAttribute('aria-pressed',String(ranges.get(b.dataset.period)===hours));
 title.textContent='Resumo do período ('+label+')';
 clear('Consultando histórico oficial','Aguardando a resposta de /api/history.');
 try{
  const response=await fetch('/api/history?hours='+hours,{cache:'no-store',headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const data=await response.json();
  if(id!==requestId)return;
  draw(normalize(data,hours),hours);
 }catch{
  if(id===requestId)clear('Histórico temporariamente indisponível',
    'Não foi possível validar a resposta oficial. A última medição do painel permanece independente.');
 }
}
for(const b of buttons)b.addEventListener('click',()=>load(ranges.get(b.dataset.period)||24));
load(24);
setInterval(()=>{if(document.visibilityState==='visible')load(selected)},5*60*1000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load(selected)});
})();
