/* Contrato público snapshot.v1. Nenhuma consulta às fontes oficiais ocorre no navegador. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RDGVCore = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const SCHEMA = 'monitor-rio-doce.snapshot.v1';
  const STATION = '56850000';
  const WINDOWS = Object.freeze({ '24h':24, '48h':48, '7d':168, '30d':720 });
  const MAX_AGE_MS = 60 * 60 * 1000;
  const MAX_GAP_MS = 2 * 60 * 60 * 1000;
  const validISO = v => typeof v === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(v)
    && Number.isFinite(Date.parse(v));
  const validLevel = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10000;
  const qualityOK = q => ['validated','VALIDATED','verified','historical_verified'].includes(q);
  const stationOK = p => String(p.station_code || p.station_code_ana || '') === STATION;
  const sourceOK = p => typeof p.source === 'string' && p.source.trim().length > 0;
  const readingOK = p => p && typeof p === 'object' && stationOK(p)
    && validISO(p.observed_at_utc) && validLevel(p.level_cm)
    && qualityOK(p.quality) && sourceOK(p);
  function validateSnapshot(data) {
    if (!data || Array.isArray(data) || typeof data !== 'object' || data.schema !== SCHEMA) {
      throw new Error('Schema incompatível: somente snapshot.v1 é aceito');
    }
    if (!validISO(data.generated_at) || !Array.isArray(data.history) || !data.health ||
        typeof data.health !== 'object') {
      throw new Error('Snapshot incompleto ou com data inválida');
    }
    if (data.current !== null && data.current !== undefined && typeof data.current !== 'object') {
      throw new Error('Leitura atual com formato inválido');
    }
    return data;
  }
  function currentState(data, nowMs) {
    const p = data.current, h = data.health || {};
    const publicationGate = data.publication_allowed === true &&
      data.mode === 'operational' && h.stale === false;
    if (!publicationGate || !readingOK(p) ||
        !validISO(p.fetched_at_utc) || !validISO(h.last_success_at)) {
      return { valid:false, reason:'Sem medição operacional validada; consulte as fontes oficiais.' };
    }
    const observed = Date.parse(p.observed_at_utc);
    const fetched = Date.parse(p.fetched_at_utc);
    if (observed > nowMs + 5*60*1000 || fetched < observed || fetched > nowMs + 5*60*1000 ||
        nowMs - observed > MAX_AGE_MS || nowMs - fetched > MAX_AGE_MS) {
      return { valid:false, reason:'Última leitura antiga ou com horário inconsistente. Não é nível atual.' };
    }
    return { valid:true, reading:p };
  }
  function safeHistory(data, key, nowMs) {
    if (!Object.hasOwn(WINDOWS, key)) throw new Error('Janela desconhecida');
    const start = nowMs - WINDOWS[key] * 3600000;
    const grouped = new Map();
    for (const p of data.history) {
      if (!readingOK(p)) continue;
      const t = Date.parse(p.observed_at_utc);
      if (t < start || t > nowMs + 5*60*1000) continue;
      const bucket = grouped.get(t) || [];
      bucket.push(p);
      grouped.set(t, bucket);
    }
    // Medições conflitantes no mesmo horário não entram no gráfico.
    return Array.from(grouped.entries())
      .filter(([, group]) => group.every(p => p.level_cm === group[0].level_cm))
      .map(([time, group]) => ({...group[0], time}))
      .sort((a,b) => a.time - b.time);
  }
  function segments(points) {
    if (points.length < 2) return [];
    const out = [], segment = [points[0]];
    for (let i=1;i<points.length;i++) {
      if (points[i].time - points[i-1].time > MAX_GAP_MS) {
        if (segment.length >= 2) out.push(segment.slice());
        segment.length=0;
      }
      segment.push(points[i]);
    }
    if (segment.length >= 2) out.push(segment.slice());
    return out;
  }
  function thresholds(data, nowMs) {
    const t = data.thresholds;
    if (!t || t.verified !== true || t.validity_status !== 'homologated' ||
        !validISO(t.valid_from) || !validISO(t.valid_until) ||
        !validISO(t.verified_at) || typeof t.source !== 'string' || !t.source.trim() ||
        Date.parse(t.valid_from) > nowMs || Date.parse(t.valid_until) <= nowMs ||
        ![t.attention_cm,t.alert_cm,t.flood_cm].every(validLevel) ||
        !(t.attention_cm < t.alert_cm && t.alert_cm < t.flood_cm)) return null;
    return t;
  }
  return { SCHEMA, STATION, WINDOWS, MAX_AGE_MS, MAX_GAP_MS, validISO,
    validateSnapshot, currentState, safeHistory, segments, thresholds };
});
