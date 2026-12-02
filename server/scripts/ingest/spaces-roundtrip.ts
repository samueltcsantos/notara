// Teste real do adapter Spaces: put → head → get → delete, somente em notara/_test/.
// Não imprime credenciais. Uso: npm run spaces:roundtrip
import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { putObject, headObject, getObjectBuffer, deleteObject } from '../../src/storage/spaces.ts';

const PREFIX = 'notara/_test/';
const key = `${PREFIX}roundtrip/${randomUUID()}.json.gz`;
const payload = Buffer.from(JSON.stringify({ schemaVersion: 1, plain: 'teste de round-trip', synced: null }), 'utf8');
const gz = gzipSync(payload);
const sha256 = createHash('sha256').update(payload).digest('hex');

const put = await putObject(key, gz, {
  contentType: 'application/json',
  contentEncoding: 'gzip',
  metadata: { schema: '1', sha256 },
  prefix: PREFIX,
});
console.log('put', { key: put.key, size: put.size, etag: put.etag ? 'ok' : 'missing' });

const head = await headObject(key);
console.log('head', { found: !!head, size: head?.size, sizeMatch: head?.size === gz.length, metaSha: head?.metadata.sha256 === sha256 });

const back = gunzipSync(await getObjectBuffer(key));
const roundtripOk = createHash('sha256').update(back).digest('hex') === sha256;
console.log('get', { roundtripOk });

await deleteObject(key, PREFIX);
const gone = (await headObject(key)) === null;
console.log('delete', { removed: gone });

if (!head || !roundtripOk || !gone) {
  console.error('FALHOU');
  process.exit(1);
}
console.log('OK: round-trip Spaces validado em', PREFIX);
