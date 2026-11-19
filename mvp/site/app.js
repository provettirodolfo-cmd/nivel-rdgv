(() => {
'use strict';
const $=id=>document.getElementById(id);
const FIFTEEN_MIN=15*60*1000;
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
  $('current-message').textContent='Última cota oficial publicada há '+ageLabel+(old?' (medição antiga).':'.')+' Não é previsão de inundação.';
  $('measured-at').textContent=fmt(reading.observed_at);
  $('source-name').textContent='SGB/SACE';
  const query=data.last_query;
  $('last-query-status').textContent=query?.status?(query.status+(query.checked_at?' · '+fmt(query.checked_at):'')):'Não disponível';
  $('status-pill').textContent=old?'Leitura antiga':'Leitura publicada';
  $('status-pill').classList.toggle('ok',!old);
  $('refresh-message').textContent='Consulta realizada em '+fmt(new Date().toISOString())+'. Próxima em 15 minutos.';
 }catch{
  $('current-level').textContent='Nível indisponível';
  $('current-level').classList.add('unavailable');
  $('current-message').textContent='Nível indisponível. Consulte o SGB/SACE.';
  $('measured-at').textContent='Não disponível';
  $('source-name').textContent='SGB/SACE';
  $('last-query-status').textContent='Não disponível';
  $('status-pill').textContent='Sem dado publicado';
  $('status-pill').classList.remove('ok');
  $('refresh-message').textContent='Nova tentativa de consulta em 15 minutos.';
 }
}
$('refresh').addEventListener('click',refresh);
refresh();setInterval(refresh,FIFTEEN_MIN);
})();