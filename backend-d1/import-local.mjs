import { readFile } from 'node:fs/promises';
import { openLocal } from './local-d1.mjs';
import { ingest, MAX_ROWS } from './staging.mjs';

const [envelopePath, evidencePath, persist] = process.argv.slice(2);
if (!envelopePath || !evidencePath || !persist) {
  throw new Error('Usage: npm run import:local -- envelope.json evidence-file .wrangler/ensaio');
}
const { capture, rows } = JSON.parse(await readFile(envelopePath, 'utf8'));
if (!Array.isArray(rows) || rows.length < 1 || rows.length > 2000) throw new Error('invalid import size');
const raw = await readFile(evidencePath);
const local = openLocal(persist);
try {
  const db = await local.getD1Database('DB');
  const migration = await readFile(new URL('./migrations/0001_staging.sql', import.meta.url), 'utf8');
  const statements = migration.split(';').map(sql => sql.trim()).filter(Boolean);
  await db.batch(statements.map(sql => db.prepare(sql.replace(/^CREATE (TABLE|INDEX)/, '$& IF NOT EXISTS'))));
  for (let start = 0; start < rows.length; start += MAX_ROWS) {
    const receipt = await ingest(db, capture, rows.slice(start, start + MAX_ROWS), raw);
    console.log(JSON.stringify({ start, ...receipt }));
  }
} finally {
  await local.dispose();
}
