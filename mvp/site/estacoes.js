(() => {
'use strict';
const ids=[102,8551,150,8501,153,151,152,50];
const defaults={
102:['Ponte Nova','Rio Piranga'],8551:['Cachoeira dos Óculos','Rio Doce'],150:['Belo Oriente','Rio Doce'],
8501:['Rio Piracicaba','Rio Piracicaba'],153:['Nova Era Telemétrica','Rio Piracicaba'],151:['Mário de Carvalho','Rio Piracicaba'],
152:['Naque Velho','Rio Santo Antônio'],50:['Governador Valadares','Rio Doce']
};
const fmtTime=v=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(v));
const formatLevel=cm=>Number(cm).toLocaleString('pt-BR',{maximumFractionDigits:1});
function safeText(e,t){e.textContent=String(t);}
function renderStation(id,obj){
 const el=document.querySelector('[data-id="'+id+'"]');if(!el)return;
 el.replaceChildren();
 const h=document.createElement('h4');safeText(h,obj?.name||defaults[id][0]);
 const river=document.createElement('div');river.className='river';safeText(river,obj?.river||defaults[id][1]);
 const cota=document.createElement('div');cota.className='cota';
 const meter=document.createElement('div');meter.className='meter';
 const record=document.createElement('div');record.className='record';
 const status=document.createElement('div');status.className='status';
 const row=obj?.reading;
 if(obj?.id===id&&row&&typeof row.level_cm==='number'&&row.level_cm>=0&&row.level_cm<=2000 &&
    Number.isFinite(Date.parse(row.observed_at))&&Number.isFinite(Date.parse(row.checked_at)) &&
    Date.parse(row.observed_at)<=Date.now()+300000&&Date.parse(row.observed_at)<=Date.parse(row.checked_at)){
   safeText(cota,formatLevel(row.level_cm)+' cm');
   meter.innerHTML='<span class="water" aria-hidden="true">≈</span><span>Cota na régua local</span>';
   const strong=document.createElement('strong');safeText(strong,'Medição: '+fmtTime(row.observed_at));record.append(strong);
   const age=Math.max(0,Math.round((Date.now()-Date.parse(row.observed_at))/60000));
   const old=age>60;
   safeText(status,old?'Última publicação, leitura antiga':'Última leitura publicada');
   if(!old)status.classList.add('live');
 }else{
   safeText(cota,'—');
   meter.innerHTML='<span class="water" aria-hidden="true">≈</span><span>Sem cota recuperada</span>';
   safeText(record,'Horário da medição indisponível');
   safeText(status,'Consultar a fonte oficial');
 }
 el.append(h,river,cota,meter,record,status);
}
const empty=()=>ids.forEach(id=>renderStation(id,null));
async function refresh(){
 const label=document.getElementById('update-status');safeText(label,'Consultando dados publicados…');
 try{
 const r=await fetch('/api/stations',{cache:'no-store'});
 if(!r.ok)throw Error('No source');
 const j=await r.json();
 if(j.schema!=='nivel-rdgv.stations.v1'||j.source!=='SGB/SACE'||!Array.isArray(j.stations))throw Error('Invalid schema');
 const all=new Map(j.stations.map(s=>[s.id,s]));
 ids.forEach(id=>renderStation(id,all.get(id)));
 safeText(label,'Consulta às '+fmtTime(new Date().toISOString())+'; próxima em 15 minutos.');
 }catch{empty();safeText(label,'Leituras indisponíveis. Nova tentativa em 15 minutos.')}
}
document.getElementById('refresh').addEventListener('click',refresh);
empty();refresh();setInterval(refresh,15*60*1000);
})();