'use strict';
/* Ensaio: lê somente cópia fiel versionada do snapshot P-B02, jamais ANA/SACE. */
(() => {
  const C = window.RDGVCore;
  const el = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const createSVG = (tag, attrs, content) => {
    const node = document.createElementNS(NS, tag);
    for (const [key,value] of Object.entries(attrs || {})) node.setAttribute(key, String(value));
    if (content != null) node.textContent = content;
    return node;
  };
  const formatTime = iso => {
    if (!C.validISO(iso)) return 'Horário indisponível';
    return new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',
      month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(iso));
  };
  const formatMeters = cm => (cm/100).toLocaleString('pt-BR',
    {minimumFractionDigits:2,maximumFractionDigits:2}) + ' m';
  const formatCM = cm => cm.toLocaleString('pt-BR',{maximumFractionDigits:1}) + ' cm';
  let snapshot = null, range = '24h', exposureAllowed = false;
  const clearDynamic = () => {
    el('current-level').textContent = '—';
    el('current-note').textContent = 'Sem medição operacional validada';
    el('historic-level').textContent = '—';
    el('historic-time').textContent = 'Referência indisponível';
    el('historic-origin').textContent = 'Não representa nível atual';
    el('trend-value').textContent = 'Indisponível';
    el('forecast-value').textContent = 'Indisponível';
    el('threshold-note').textContent = 'Limiar SGB indisponível: vigência ainda não homologada.';
    el('thresholds').replaceChildren(Object.assign(document.createElement('p'),
      {className:'threshold-unverified',textContent:'Atenção, alerta e inundação: não exibidos até homologação documental.'}));
    el('chart').replaceChildren(Object.assign(document.createElement('p'),
      {className:'empty',textContent:'Histórico insuficiente para construir uma curva real.'}));
    el('history-rows').replaceChildren();
    const tr = document.createElement('tr'), td = document.createElement('td');
    td.colSpan = 4; td.textContent = 'Sem medições verificadas na janela.';
    tr.append(td); el('history-rows').append(tr);
    el('chart-summary').textContent = 'Sem medições verificadas na janela.';
    el('status-footer').textContent = 'Sem coleta atual validada';
  };
  function renderThresholds(data, nowMs) {
    const t = C.thresholds(data, nowMs);
    if (!t) return;
    el('threshold-note').textContent = 'Vigência homologada no snapshot, até ' + formatTime(t.valid_until) +
      '. Consulte o documento oficial antes de qualquer decisão.';
    const labels = [['Atenção',t.attention_cm],['Alerta',t.alert_cm],['Inundação',t.flood_cm]];
    const list = document.createElement('dl');
    list.className = 'threshold-list';
    for (const [label,cm] of labels) {
      const item = document.createElement('div'), dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=label; dd.textContent=formatCM(cm);
      item.append(dt,dd); list.append(item);
    }
    el('thresholds').replaceChildren(list);
  }
  function renderTable(points) {
    const rows = el('history-rows');
    rows.replaceChildren();
    if (!points.length) {
      const row = document.createElement('tr'), cell = document.createElement('td');
      cell.colSpan=4;cell.textContent='Nenhuma medição verificada na janela escolhida.';
      row.append(cell);rows.append(row);return;
    }
    for (const p of points) {
      const tr = document.createElement('tr');
      [formatTime(p.observed_at_utc),formatCM(p.level_cm),p.source,'Verificada'].forEach(value=>{
        const td=document.createElement('td');td.textContent=value;tr.append(td);
      });
      rows.append(tr);
    }
  }
  function drawHistory(data, nowMs) {
    const points = C.safeHistory(data, range, nowMs);
    renderTable(points);
    if (points.length < 2) {
      el('chart').replaceChildren(Object.assign(document.createElement('p'),
        {className:'empty',textContent:'Sem curva: são necessárias duas medições válidas em horários distintos.'}));
      el('chart-summary').textContent = points.length + ' medição(ões) verificada(s) na janela de ' + range + '.';
      return;
    }
    const segments = C.segments(points);
    const times = points.map(p=>p.time), levels=points.map(p=>p.level_cm);
    const xmin = Math.min(...times), xmax=Math.max(...times);
    const ymin=Math.min(...levels), ymax=Math.max(...levels);
    const ypad = Math.max(10,(ymax-ymin)*0.2);
    const lo=ymin-ypad,hi=ymax+ypad;
    const x=t=>65+610*(t-xmin)/(xmax-xmin);
    const y=v=>225-170*(v-lo)/(hi-lo);
    const svg=createSVG('svg',{viewBox:'0 0 720 280',role:'img',
      'aria-labelledby':'history-svg-title history-svg-desc',preserveAspectRatio:'xMidYMid meet'});
    svg.append(createSVG('title',{id:'history-svg-title'},'Nível verificado do Rio Doce'),
      createSVG('desc',{id:'history-svg-desc'},points.length+' medições, '+segments.length+
        ' trecho(s) conectado(s). Lacunas acima de duas horas não são ligadas; dados também disponíveis na tabela.'));
    for(let i=0;i<4;i++) {
      const value=lo+(hi-lo)*i/3, pos=y(value);
      svg.append(createSVG('line',{x1:65,y1:pos,x2:675,y2:pos,class:'grid-line'}));
      svg.append(createSVG('text',{x:56,y:pos+4,'text-anchor':'end',class:'axis-label'},Math.round(value)+' cm'));
    }
    svg.append(createSVG('text',{x:65,y:261,class:'axis-label'},formatTime(points[0].observed_at_utc)),
      createSVG('text',{x:675,y:261,'text-anchor':'end',class:'axis-label'},formatTime(points[points.length-1].observed_at_utc)));
    for(const segment of segments) svg.append(createSVG('polyline',{
      points:segment.map(p=>x(p.time).toFixed(1)+','+y(p.level_cm).toFixed(1)).join(' '),
      fill:'none',stroke:'#087f78','stroke-width':3.5,'stroke-linejoin':'round','stroke-linecap':'round'
    }));
    for(const p of points) {
      const dot=createSVG('circle',{cx:x(p.time),cy:y(p.level_cm),r:5,fill:'#087f78'});
      dot.append(createSVG('title',{},formatTime(p.observed_at_utc)+': '+formatCM(p.level_cm)));
      svg.append(dot);
    }
    el('chart').replaceChildren(svg);
    el('chart-summary').textContent = points.length+' medições verificadas em '+range+
      '. '+(segments.length ? segments.length+' trecho(s) contínuo(s).' : 'Pontos isolados por lacunas; sem curva conectada.');
  }
  function render(data) {
    C.validateSnapshot(data);
    snapshot=data;
    clearDynamic();
    const nowMs=Date.now();
    exposureAllowed=C.displayGate(data,nowMs);
    el('generated-time').textContent='Snapshot gerado: '+formatTime(data.generated_at);
    const state=C.currentState(data,nowMs);
    el('data-status').textContent = data.publication_allowed === false
      ? 'ENSAIO P-B02: publicação em HOLD. Sem leitura atual, histórico operacional ou previsão disponível.'
      : state.valid ? 'Medição validada no arquivo de ensaio, sem liberação pública.'
      : 'Sem nível atual certificado: '+state.reason;
    if (state.valid) {
      el('current-level').textContent=formatMeters(state.reading.level_cm);
      el('current-note').textContent='Sensor: '+formatTime(state.reading.observed_at_utc)+
        ' • Consultado: '+formatTime(state.reading.fetched_at_utc)+
        ' • Fonte: '+state.reading.source;
      el('status-footer').textContent='Snapshot operacional válido, visualização demonstrativa';
    }
    const ref = C.safeHistoricalReference(data, nowMs);
    if (ref) {
      el('historic-level').textContent=formatMeters(ref.level_cm);
      el('historic-time').textContent='Registro histórico: '+formatTime(ref.observed_at_utc);
      el('historic-origin').textContent = (typeof ref.source === 'string' ? ref.source : 'Origem não informada')+
        ' • NÃO É NÍVEL ATUAL';
    }
    // F01.2: previsao so aparece com gate temporal e leitura corrente validos.
    if (exposureAllowed && state.valid && data.forecast?.status === 'experimental') {
      el('forecast-value').textContent = 'Experimental, não operacional';
    }
    renderThresholds(data,nowMs);
    drawHistory(data,nowMs);
  }
  document.querySelectorAll('[data-range]').forEach(button=>button.addEventListener('click',()=>{
    range=button.dataset.range;
    document.querySelectorAll('[data-range]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    if(snapshot) render(snapshot);
  }));
  // Revoga a exibicao quando a aba aberta envelhece, sem nova requisicao de rede.
  setInterval(()=>{
    if(snapshot && exposureAllowed && !C.displayGate(snapshot,Date.now()))render(snapshot);
  },30000);
  clearDynamic();
  fetch('data/snapshot.v1.json',{cache:'no-store',headers:{'Accept':'application/json'}})
    .then(resp=>{if(!resp.ok)throw new Error('HTTP '+resp.status);return resp.json();})
    .then(render)
    .catch(err=>{
      snapshot=null;exposureAllowed=false;clearDynamic();
      el('generated-time').textContent='Dados não carregados';
      el('data-status').textContent='Indisponível: '+err.message+'. Consulte o SGB/SACE.';
      el('status-footer').textContent='Erro na leitura do snapshot';
    });
  window.addEventListener('pageshow',()=>{if(snapshot)render(snapshot);});
})();
