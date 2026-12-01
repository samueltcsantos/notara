import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool } from '../src/db/pool.ts';

const dir = join(import.meta.dirname, '..', 'migrations');
await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
for (const f of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(f)) continue;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(await readFile(join(dir, f), 'utf8'));
    await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
    await c.query('COMMIT');
    console.log('applied', f);
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
await pool.end();
