'use strict';
const el = id => document.getElementById(id);
const fmtTime = value => {
  if (!value) return 'Horário indisponível';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Horário inválido';
  return new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo', day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d) + ' BRT';
};
const meters = n => (Number(n)/100).toLocaleString('pt-BR', {minimumFractionDigits:2,maximumFractionDigits:2}) + ' m';
function render(data) {
  if (!data || data.schema !== 'monitor-rio-doce.snapshot.v1') throw new Error('Contrato de dados incompatível');
  el('generated-time').textContent = 'Arquivo gerado: ' + fmtTime(data.generated_at);
  const validOperational = data.mode === 'operational' && data.current && data.current.quality === 'validated' && data.health?.stale === false;
  if (validOperational) {
    el('current-level').textContent = meters(data.current.level_cm);
    el('current-note').textContent = 'Medição: ' + fmtTime(data.current.observed_at_utc);
    el('status-footer').textContent = 'Coleta operacional validada';
  } else {
    el('current-level').textContent = '—';
    el('current-note').textContent = 'Indisponível: nenhuma leitura operacional validada';
    el('status-footer').textContent = 'Sem medição atual validada';
  }
  const ref = data.historical_reference;
  el('historic-level').textContent = ref ? meters(ref.level_cm) : '—';
  el('historic-time').textContent = ref ? fmtTime(ref.observed_at_utc) : 'Sem referências';
  el('historic-origin').textContent = ref ? ref.source : 'SGB/SACE';
  el('trend-value').textContent = validOperational && data.trend?.status === 'rising' ? 'Subindo' : validOperational && data.trend?.status === 'falling' ? 'Descendo' : validOperational && data.trend?.status === 'stable' ? 'Estável' : 'Indisponível';
  el('forecast-value').textContent = data.forecast?.status === 'validated' ? 'Consulte os horizontes' : 'Em validação';
  const points = Array.isArray(data.history) ? data.history.filter(x => x && Number.isFinite(x.level_cm) && Number.isFinite(new Date(x.observed_at_utc).getTime())).sort((a,b)=>new Date(a.observed_at_utc)-new Date(b.observed_at_utc)) : [];
  if (points.length < 2) return;
  const minTime = new Date(points[0].observed_at_utc).getTime();
  const maxTime = new Date(points[points.length-1].observed_at_utc).getTime();
  const low = Math.min(...points.map(x=>x.level_cm)) - 20;
  const high = Math.max(...points.map(x=>x.level_cm)) + 20;
  if (minTime === maxTime) return;
  const xy=points.map(p=>`${35+510*(new Date(p.observed_at_utc).getTime()-minTime)/(maxTime-minTime)},${214-180*(p.level_cm-low)/(high-low)}`).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 580 250'); svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Curva de medições históricas, não previsão. '+points.length+' pontos');
  svg.style.width='100%';svg.style.height='100%';
  const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('fill','none');line.setAttribute('stroke','#079c94');line.setAttribute('stroke-width','3.5');line.setAttribute('points',xy);svg.appendChild(line);
  points.forEach(p=>{const circle=document.createElementNS(svg.namespaceURI,'circle');circle.setAttribute('cx',35+510*(new Date(p.observed_at_utc).getTime()-minTime)/(maxTime-minTime));circle.setAttribute('cy',214-180*(p.level_cm-low)/(high-low));circle.setAttribute('r','4');circle.setAttribute('fill','#07877f');const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=fmtTime(p.observed_at_utc)+' · '+meters(p.level_cm);circle.appendChild(title);svg.appendChild(circle);});
  el('chart').replaceChildren(svg);
}
fetch('data/latest.json', {cache:'no-store'}).then(r => {if(!r.ok) throw Error('HTTP '+r.status);return r.json();}).then(render).catch(err => {
  el('generated-time').textContent = 'Dados não carregados';
  el('status-footer').textContent = 'Falha de leitura: ' + err.message;
});
