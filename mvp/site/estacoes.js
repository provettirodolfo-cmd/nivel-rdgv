(() => {
'use strict';
const ids=[102,8551,150,8501,153,151,152,50];
const defaults={
 102:['Ponte Nova','Rio Piranga'],8551:['Cachoeira dos Óculos','Rio Doce'],
 150:['Belo Oriente','Rio Doce'],8501:['Rio Piracicaba','Rio Piracicaba'],
 153:['Nova Era Telemétrica','Rio Piracicaba'],151:['Mário de Carvalho','Rio Piracicaba'],
 152:['Naque Velho','Rio Santo Antônio'],50:['Governador Valadares','Rio Doce']
};
const formatDate=v=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(v));
const formatLevel=cm=>cm.toLocaleString('pt-BR',{maximumFractionDigits:1});
const ageLabel=minutes=>{
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;
 return days?days+'d '+hours+'h':hours?hours+'h '+mins+'min':mins+'min';
};
const validTime=v=>typeof v==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
function add(el,tag,text,cls){
 const node=document.createElement(tag);if(cls)node.className=cls;
 node.textContent=String(text);el.append(node);return node;
}
function validReading(obj,id){
 const r=obj?.reading,now=Date.now();
 return obj?.id===id&&['published','older_publication'].includes(obj.status)&&
 obj.last_publication_status==='published'&&r?.source==='SGB/SACE'&&
 typeof r.level_cm==='number'&&Number.isFinite(r.level_cm)&&r.level_cm>=0&&r.level_cm<=2000&&
 validTime(r.observed_at)&&validTime(r.checked_at)&&
 Date.parse(r.observed_at)<=Date.parse(r.checked_at)&&
 Date.parse(r.checked_at)<=now+300000&&Date.parse(r.observed_at)<=now+300000&&
 /^[a-f0-9]{64}$/i.test(r.evidence_sha256??'')&&
 r.publication_url==='https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
}
function renderStation(id,obj){
 const el=document.querySelector('[data-id="'+id+'"]');if(!el)return;
 el.replaceChildren();
 add(el,'h4',defaults[id][0]+' · SACE '+id);
 add(el,'div',defaults[id][1],'river');
 const r=validReading(obj,id)?obj.reading:null;
 if(r){
  const age=Math.max(0,Math.round((Date.now()-Date.parse(r.observed_at))/60000));
  add(el,'div',formatLevel(r.level_cm)+' cm','cota');
  add(el,'div','Cota da régua local · SGB/SACE','meter');
  const detail=add(el,'div','Medição: '+formatDate(r.observed_at)+' · há '+ageLabel(age),'record');
  detail.title='Horário original SACE: '+(r.observed_at_raw??'')+' (GMT-3)';
  const status=add(el,'div',age>60?'Última publicação, leitura antiga':'Última leitura publicada','status');
  if(age<=60)status.classList.add('live');
 }else{
  add(el,'div','Nível indisponível','cota');
  add(el,'div','Sem cota oficial verificável','meter');
  add(el,'div','Horário da medição indisponível','record');
  add(el,'div','Sem leitura publicada verificada','status');
 }
 const check=obj?.last_query;
 const queryLabel=check?.status==='published'?'Consulta: publicada':
  check?.status==='unavailable'?'Consulta: sem nova cota':
  check?.status==='source_error'?'Consulta: falha na fonte':
  check?.status==='invalid'?'Consulta: inválida':'Consulta: ainda não realizada';
 const queryTime=validTime(check?.checked_at)?' · '+formatDate(check.checked_at):'';
 add(el,'div',queryLabel+queryTime,'record');
}
const empty=()=>ids.forEach(id=>renderStation(id,null));
async function refresh(){
 const label=document.getElementById('update-status');
 label.textContent='Lendo a API do monitor…';
 try{
  const r=await fetch('/api/stations',{cache:'no-store'});
  if(!r.ok)throw Error('API indisponível');
  const j=await r.json();
  if(j.schema!=='nivel-rdgv.stations.v1'||j.source!=='SGB/SACE'||!Array.isArray(j.stations)||
    j.stations.length!==8||new Set(j.stations.map(s=>s.id)).size!==8)throw Error('Contrato de estações inválido');
  const all=new Map(j.stations.map(s=>[s.id,s]));
  ids.forEach(id=>renderStation(id,all.get(id)));
  label.textContent='API consultada às '+formatDate(new Date().toISOString())+'. Próxima verificação em 15 minutos.';
 }catch{
  empty();label.textContent='Leituras indisponíveis. Nova tentativa de API em 15 minutos.';
 }
}
document.getElementById('refresh').addEventListener('click',refresh);
empty();refresh();setInterval(refresh,15*60*1000);
})();
