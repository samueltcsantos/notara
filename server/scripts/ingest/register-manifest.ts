// Registra um manifesto (work/manifests/*.ndjson) no Postgres. Idempotente.
// Uso: node --import tsx scripts/ingest/register-manifest.ts work/manifests/legiao-urbana.ndjson
import { registerManifestFile } from '../../src/services/register.ts';
import { pool } from '../../src/db/pool.ts';

const file = process.argv[2];
if (!file) { console.error('Informe o caminho do manifesto.'); process.exit(2); }
try {
  console.log('registro', await registerManifestFile(file));
} finally {
  await pool.end();
}
