import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openLocal } from './local-d1.mjs';
import { ingest, sha256, MAX_ROWS, MAX_EVIDENCE_BYTES } from './staging.mjs';

async function fixture(kind = 'rest-trial', value = '123.00') {
  const evidence = new TextEncoder().encode(JSON.stringify({ kind, value }));
  const hash = await sha256(evidence);
  const capture = {
    kind, station_code_ana: '56850000', fetched_at_utc: '2026-11-18T21:00:00.1234567Z',
    raw_http_sha256: hash, raw_http_bytes: evidence.length, manifest_sha256: hash,
    evidence_ref: 'fixture/observation'
  };
  const row = {
    station_code_ana: '56850000',
    source_id: { 'manual-trial': 'MANUAL_OFFICIAL_TRIAL', 'rest-trial': 'ANA_REST_TRIAL',
      'b01-history': 'ANA_LEGACY_SERVICEANA' }[kind],
    observed_at_raw: '2026-11-18 17:00:00', variable: 'level', value_raw: value,
    raw_http_sha256: hash, fetched_at_utc: capture.fetched_at_utc
  };
  if (kind === 'b01-history') {
    Object.assign(capture, {
      request_url: 'https://telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos?codEstacao=56850000&dataInicio=17%2F11%2F2026&dataFim=18%2F11%2F2026',
      method: 'GET', http_status: 200, content_type: 'text/xml; charset=utf-8',
      http_date_utc: '2026-11-18T21:00:01Z', request_start_utc: '2026-11-18T21:00:00Z',
      request_end_utc: capture.fetched_at_utc, record_count: 1
    });
    Object.assign(row, { value_sha256: await sha256(JSON.stringify(value)),
      observed_timezone: null, observed_at_utc: null, level_cm: null, stale: 1, publication_allowed: 0 });
  } else {
    capture.origin_url = kind === 'manual-trial'
      ? 'https://sace.sgb.gov.br/doce/' : 'https://www.ana.gov.br/hidrowebservice';
    Object.assign(row, { unit: 'cm', source_quality_status: '0' });
  }
  return { capture, row, evidence };
}
const send = (db, f) => ingest(db, f.capture, [f.row], f.evidence);
const migration = await readFile(new URL('./migrations/0001_staging.sql', import.meta.url), 'utf8');
async function migrate(db) {
  await db.batch(migration.split(';').map(sql => sql.trim()).filter(Boolean).map(sql => db.prepare(sql)));
}

test('D1 local, retry, conflitos, rollback, limites, recuperação e persistência', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rdgv-d1-'));
  let mf = openLocal(dir, '.wrangler/build/worker.js');
  t.after(async () => {
    await mf.dispose();
    await rm(dir, { recursive: true, force: true });
  });
  let db = await mf.getD1Database('DB', 'rdgv');
  await migrate(db);
  const b01 = await fixture('b01-history');
  const manual = await fixture('manual-trial', null);
  const rest = await fixture();
  let inserted;

  await t.test('importação B01, manual e REST em namespaces independentes', async () => {
    inserted = await send(db, rest);
    assert.equal(inserted.INSERTED, 1);
    assert.equal((await send(db, b01)).INSERTED, 1);
    assert.equal((await send(db, manual)).INSERTED, 1);
    assert.deepEqual(await db.prepare('SELECT count(*) AS n FROM observations').first(), { n: 3 });
  });
  await t.test('binding privado recebe lote simulado no runtime do Worker', async () => {
    const caller = await mf.getWorker('trial-caller');
    const reply = await caller.fetch('http://local/import', {
      method: 'POST',
      body: JSON.stringify({ capture: rest.capture, rows: [rest.row], raw: Array.from(rest.evidence) })
    });
    assert.equal(reply.status, 200);
    assert.equal((await reply.json()).DUPLICATE, 1);
  });
  await t.test('replay concorrente e reenvio após recibo perdido', async () => {
    const duplicates = await Promise.all([send(db, rest), send(db, rest)]);
    assert(duplicates.every(result => result.batch_sha256 === inserted.batch_sha256 && result.DUPLICATE === 1));
    assert.equal(await db.prepare("SELECT count(*) AS n FROM audit WHERE outcome='DUPLICATE'").first('n'), 3);
    const next = await fixture('manual-trial', '5.0');
    next.row.observed_at_raw = '2026-11-18 17:15:00';
    const first = await Promise.all([send(db, next), send(db, next)]);
    assert.deepEqual(first.map(result => result.INSERTED).sort(), [0, 1]);
  });
  await t.test('conflitos de valor e qualidade conservam o original', async () => {
    assert.equal((await send(db, await fixture('rest-trial', '124.01'))).CONFLICT, 1);
    const suspect = await fixture();
    suspect.row.source_quality_status = '1';
    assert.equal((await send(db, suspect)).CONFLICT, 1);
    const row = await db.prepare("SELECT payload FROM observations WHERE source_id='ANA_REST_TRIAL'").first();
    assert.equal(JSON.parse(row.payload).value_raw, '123.00');
    assert.equal(JSON.parse(row.payload).source_quality_status, '0');
    assert.equal(await db.prepare("SELECT count(*) AS n FROM audit WHERE outcome='CONFLICT'").first('n'), 2);
  });
  await t.test('bytes, estação, relógio, lotes e campos do contrato inválidos', async () => {
    const invalid = await fixture();
    invalid.row.station_code_ana = '00000000';
    await assert.rejects(send(db, invalid), /provenance/);
    invalid.row.station_code_ana = '56850000';
    invalid.row.observed_at_raw = '2026-02-31 17:00:00';
    await assert.rejects(send(db, invalid), /observation key/);
    await assert.rejects(ingest(db, rest.capture, [rest.row], new Uint8Array(MAX_EVIDENCE_BYTES + 1)), /evidence/);
    await assert.rejects(ingest(db, rest.capture, [rest.row], new Uint8Array(rest.evidence.length)), /evidence/);
    await assert.rejects(ingest(db, rest.capture, Array(MAX_ROWS + 1).fill(rest.row), rest.evidence), /batch size/);
    await assert.rejects(ingest(db, rest.capture, [rest.row, rest.row], rest.evidence), /repeated key/);
    await assert.rejects(send(db, { ...b01, row: { ...b01.row, value_sha256: 'A'.repeat(64) } }), /B01 value hash/);
  });
  await t.test('falha de quota simulada reverte captura e auditoria', async () => {
    const f = await fixture('manual-trial', '6.0');
    f.row.observed_at_raw = '2026-11-18 17:30:00';
    const count = async table => db.prepare('SELECT count(*) AS n FROM ' + table).first('n');
    const tables = ['captures', 'audit', 'observations'];
    const before = await Promise.all(tables.map(count));
    await db.prepare("CREATE TRIGGER simulate_full BEFORE INSERT ON observations BEGIN SELECT RAISE(ABORT,'disk full simulation'); END").run();
    await assert.rejects(send(db, f), /disk full simulation/);
    assert.deepEqual(await Promise.all(tables.map(count)), before);
    await db.prepare('DROP TRIGGER simulate_full').run();
    assert.equal((await send(db, f)).INSERTED, 1);
  });
  await t.test('reinício do emulador recupera histórico, hashes e recibos', async () => {
    await mf.dispose();
    mf = openLocal(dir, '.wrangler/build/worker.js');
    db = await mf.getD1Database('DB', 'rdgv');
    assert.equal(await db.prepare('SELECT count(*) AS n FROM observations').first('n'), 5);
    assert.equal((await send(db, b01)).DUPLICATE, 1);
    assert.equal((await send(db, rest)).DUPLICATE, 1);
  });
  await t.test('Worker isolado mantém snapshot sem cache mesmo com falha D1', async () => {
    const url = 'http://local/snapshot.v1.json';
    await db.prepare('DROP TABLE observations').run();
    const response = await mf.dispatchFetch(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const payload = await response.json();
    assert.equal(payload.schema, 'monitor-rio-doce.snapshot.v1');
    assert.equal(payload.current, null);
    assert.deepEqual(payload.history, []);
    assert.equal(payload.historical_reference, null);
    assert.equal(payload.forecast.probabilities, null);
    assert.equal(payload.stale, true);
    assert.equal(payload.publication_allowed, false);
    assert.equal((await mf.dispatchFetch(url, { method: 'HEAD' })).status, 200);
    assert.equal(await (await mf.dispatchFetch(url, { method: 'HEAD' })).text(), '');
    assert.equal((await mf.dispatchFetch(url, { method: 'POST' })).status, 405);
    assert.equal((await mf.dispatchFetch('http://local/ingest', { method: 'POST' })).status, 404);
  });
});
