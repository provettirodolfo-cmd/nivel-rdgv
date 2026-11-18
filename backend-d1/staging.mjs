export const MAX_ROWS = 40;
export const MAX_EVIDENCE_BYTES = 128 * 1024;

const sources = {
  'b01-history': 'ANA_LEGACY_SERVICEANA',
  'manual-trial': 'MANUAL_OFFICIAL_TRIAL',
  'rest-trial': 'ANA_REST_TRIAL'
};
const hex = /^[A-F0-9]{64}$/;
const time = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})?$/;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const decimal = /^[+-]?\d+(?:\.\d+)?$/;
const encoder = new TextEncoder();

export async function sha256(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function requireInput(ok, message) {
  if (!ok) throw new TypeError(message);
}

function validTime(value, pattern) {
  if (typeof value !== 'string' || !pattern.test(value)) return false;
  const calendar = value.slice(0, 19).replace(' ', 'T');
  const time = Date.parse(calendar + 'Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === calendar &&
    Number.isFinite(Date.parse(value.replace(' ', 'T') + (/Z$|[+-]\d\d:\d\d$/.test(value) ? '' : 'Z')));
}

export async function ingest(db, capture, rows, rawEvidence) {
  const source = Object.hasOwn(sources, capture.kind) ? sources[capture.kind] : null;
  const legacy = capture.kind === 'b01-history';
  requireInput(source && hex.test(capture.raw_http_sha256) && hex.test(capture.manifest_sha256),
    'invalid source or capture hash');
  requireInput(capture.station_code_ana === '56850000', 'invalid station');
  requireInput(typeof capture.fetched_at_utc === 'string' && validTime(capture.fetched_at_utc, utc),
    'invalid acquisition time');
  requireInput(typeof capture.evidence_ref === 'string' &&
    /^[a-zA-Z0-9_.:/-]{1,240}$/.test(capture.evidence_ref), 'invalid private evidence reference');
  requireInput(rawEvidence instanceof Uint8Array && rawEvidence.length > 0 &&
    rawEvidence.length <= MAX_EVIDENCE_BYTES && rawEvidence.length === capture.raw_http_bytes &&
    await sha256(rawEvidence) === capture.raw_http_sha256, 'invalid evidence bytes or hash');
  requireInput(Array.isArray(rows) && rows.length > 0 && rows.length <= MAX_ROWS, 'invalid batch size');

  let sourceMetadata;
  if (!legacy) {
    const origin = new URL(capture.origin_url);
    const authorizedOrigins = capture.kind === 'manual-trial'
      ? ['https://sace.sgb.gov.br', 'https://www.sgb.gov.br', 'https://www.ana.gov.br', 'https://www.gov.br']
      : ['https://www.ana.gov.br'];
    requireInput(authorizedOrigins.includes(origin.origin) && !origin.username && !origin.password &&
      !origin.search && !origin.hash &&
      (origin.hostname !== 'www.gov.br' || origin.pathname.startsWith('/ana/')),
      'invalid trial source URL');
    sourceMetadata = { origin_url: origin.href };
  }
  if (legacy) {
    const url = new URL(capture.request_url);
    requireInput(url.origin === 'https://telemetriaws1.ana.gov.br' &&
      url.pathname === '/ServiceANA.asmx/DadosHidrometeorologicos' &&
      !url.username && !url.password && !url.hash &&
      url.searchParams.get('codEstacao') === '56850000' &&
      Array.from(url.searchParams.keys()).sort().join(',') === 'codEstacao,dataFim,dataInicio' &&
      ['dataInicio', 'dataFim'].every(key => /^\d{2}\/\d{2}\/\d{4}$/.test(url.searchParams.get(key))) &&
      capture.method === 'GET' && capture.http_status === 200 &&
      capture.content_type.toLowerCase() === 'text/xml; charset=utf-8' &&
      validTime(capture.http_date_utc, utc) && validTime(capture.request_start_utc, utc) &&
      capture.request_end_utc === capture.fetched_at_utc &&
      Number.isInteger(capture.record_count) && capture.record_count > 0, 'invalid B01 HTTP metadata');
    sourceMetadata = {
      request_url: capture.request_url, method: capture.method, http_status: capture.http_status,
      content_type: capture.content_type, http_date_utc: capture.http_date_utc,
      request_start_utc: capture.request_start_utc, request_end_utc: capture.request_end_utc,
      record_count: capture.record_count
    };
  }
  const provenance = {
    kind: capture.kind, source_id: source, station_code_ana: capture.station_code_ana,
    raw_http_sha256: capture.raw_http_sha256, raw_http_bytes: capture.raw_http_bytes,
    manifest_sha256: capture.manifest_sha256, fetched_at_utc: capture.fetched_at_utc,
    evidence_ref: capture.evidence_ref, ...sourceMetadata
  };
  const provenanceJson = JSON.stringify(provenance);
  const captureKey = await sha256(provenanceJson);
  const keys = new Set();
  const normalized = await Promise.all(rows.map(async row => {
    const { observed_at_raw, variable, value_raw } = row;
    requireInput(row.station_code_ana === '56850000' && row.source_id === source &&
      row.raw_http_sha256 === capture.raw_http_sha256 && row.fetched_at_utc === capture.fetched_at_utc,
    'row provenance mismatch');
    requireInput(validTime(observed_at_raw, time) &&
      (!legacy || !/Z$|[+-]\d\d:\d\d$/.test(observed_at_raw)) &&
      ['level', 'flow', 'rain'].includes(variable), 'invalid observation key');
    requireInput(value_raw === null || (typeof value_raw === 'string' && value_raw.length <= 64 &&
      decimal.test(value_raw)), 'invalid decimal');
    const key = JSON.stringify([observed_at_raw, variable]);
    requireInput(!keys.has(key), 'repeated key within batch');
    keys.add(key);
    const value_sha256 = await sha256(JSON.stringify(value_raw));
    requireInput(!legacy || row.value_sha256 === value_sha256, 'B01 value hash mismatch');
    const status = row.source_quality_status ?? null;
    const unit = row.unit ?? null;
    requireInput(status === null || (!legacy && ['0', '1', '2'].includes(status)), 'invalid source quality');
    requireInput(unit === null || (!legacy && unit === {level: 'cm', flow: 'm³/s', rain: 'mm'}[variable]),
      'invalid source unit');
    requireInput(!legacy || (row.observed_at_utc === null && row.observed_timezone === null &&
      row.level_cm === null && row.stale === 1 && row.publication_allowed === 0), 'invalid B01 gate');
    const quality_flags = legacy
      ? ['TIMEZONE_UNVERIFIED', 'UNIT_UNVERIFIED', 'QC_NOT_EXPOSED', 'SOURCE_LEGACY_EOL', 'PUBLICATION_HOLD']
      : ['TRIAL', 'PUBLICATION_HOLD'];
    const payload = {
      observed_at_raw, variable, value_raw, unit, source_quality_status: status, quality_flags,
      observed_timezone: null, observed_at_utc: null, level_cm: null, stale: true, publication_allowed: false
    };
    return { observed_at_raw, variable, value_sha256,
      content_sha256: await sha256(JSON.stringify(payload)), payload };
  }));
  normalized.sort((a, b) => a.observed_at_raw.localeCompare(b.observed_at_raw) ||
    a.variable.localeCompare(b.variable));
  const batchSha = await sha256(JSON.stringify([captureKey, normalized]));
  const incoming = JSON.stringify(normalized.map(row => ({
    ...row, payload: JSON.stringify(row.payload)
  })));
  const station = capture.station_code_ana;
  const receivedAt = new Date().toISOString();
  const matches = 'o.source_id=? AND o.station_code_ana=? AND o.observed_at_raw=i.observed_at_raw AND o.variable=i.variable';
  const incomingRows = `SELECT json_extract(value, '$.observed_at_raw') observed_at_raw,
    json_extract(value, '$.variable') variable, json_extract(value, '$.value_sha256') value_sha256,
    json_extract(value, '$.content_sha256') content_sha256, json_extract(value, '$.payload') payload
    FROM json_each(?)`;
  const [, audit, , readback] = await db.batch([
    db.prepare('INSERT INTO captures VALUES (?,?,?) ON CONFLICT(capture_key) DO NOTHING')
      .bind(captureKey, capture.raw_http_sha256, provenanceJson),
    db.prepare(`INSERT INTO audit(received_at_utc,batch_sha256,capture_key,source_id,station_code_ana,
      observed_at_raw,variable,outcome,incoming_hash,retained_hash,incoming_value_sha256,retained_value_sha256)
      SELECT ?,?,?,?,?,i.observed_at_raw,i.variable,
      CASE WHEN o.content_sha256 IS NULL THEN 'INSERTED'
           WHEN o.content_sha256=i.content_sha256 THEN 'DUPLICATE' ELSE 'CONFLICT' END,
      i.content_sha256,coalesce(o.content_sha256,i.content_sha256),
      i.value_sha256,coalesce(o.value_sha256,i.value_sha256)
      FROM (${incomingRows}) i LEFT JOIN observations o ON ${matches}
      RETURNING id, observed_at_raw, variable, outcome, retained_hash, retained_value_sha256`)
      .bind(receivedAt, batchSha, captureKey, source, station, incoming, source, station),
    db.prepare(`INSERT INTO observations
      SELECT ?,?,observed_at_raw,variable,value_sha256,content_sha256,payload,?
      FROM (${incomingRows}) WHERE true
      ON CONFLICT(source_id,station_code_ana,observed_at_raw,variable) DO NOTHING`)
      .bind(source, station, captureKey, incoming),
    db.prepare(`SELECT o.*, c.provenance FROM (${incomingRows}) i
      JOIN observations o ON ${matches} JOIN captures c ON c.capture_key=o.capture_key`)
      .bind(incoming, source, station)
  ]);
  const stored = new Map(readback.results.map(row => [JSON.stringify([row.observed_at_raw, row.variable]), row]));
  if (audit.results.length !== rows.length || stored.size !== rows.length) throw new Error('incomplete readback');
  const counts = { INSERTED: 0, DUPLICATE: 0, CONFLICT: 0 };
  for (const receipt of audit.results) {
    const row = stored.get(JSON.stringify([receipt.observed_at_raw, receipt.variable]));
    if (!row || await sha256(row.payload) !== receipt.retained_hash ||
        await sha256(JSON.stringify(JSON.parse(row.payload).value_raw)) !== receipt.retained_value_sha256 ||
        row.content_sha256 !== receipt.retained_hash || row.value_sha256 !== receipt.retained_value_sha256 ||
        await sha256(row.provenance) !== row.capture_key) throw new Error('readback integrity failure');
    counts[receipt.outcome]++;
  }
  return { batch_sha256: batchSha, ...counts };
}
