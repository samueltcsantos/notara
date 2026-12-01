import pg from 'pg';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const envFile = join(import.meta.dirname, '..', '..', '.env');
if (existsSync(envFile)) {
  for (const l of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
  }
}
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://notara:notara_dev@localhost:5432/notara',
});
