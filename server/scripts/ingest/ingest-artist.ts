// Ingestão gradual: 1 artista por execução (etapa "spaces": letras → Spaces + manifesto).
// Idempotente: objetos são content-addressed (sha256), então reexecutar não duplica.
// Uso:
//   node --import tsx scripts/ingest/ingest-artist.ts --artist "Legião Urbana" [--dry-run] [--prefix notara/_test/]
// Padrão: prefixo notara/_test/ (teste). Nunca grava credenciais nem texto de letra nos logs.
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { norm, slugify } from '../../src/slug.ts';
import { putObject, headObject, bucket, objectUrl, NOTARA_PREFIX } from '../../src/storage/spaces.ts';

type Row = {
  grupo: string; artista: string; rank: number; versoes: number; track_id: number; lyrics_id: number | null;
  titulo: string; album: string | null; artista_dump: string; duracao_s: number; plain_lyrics: string | null;
  synced_lyrics: string | null; instrumental: boolean; source: string | null; origem: string;
};

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const artist = opt('artist');
const prefix = opt('prefix') ?? `${NOTARA_PREFIX}_test/`;
const dryRun = flag('dry-run');
if (!artist) { console.error('Informe --artist "Nome da lista-semente"'); process.exit(2); }
if (!prefix.startsWith(NOTARA_PREFIX)) { console.error(`Prefixo deve começar com ${NOTARA_PREFIX}`); process.exit(2); }

const RECORTE = join(import.meta.dirname, '..', '..', '..', 'work', 'recorte', 'lyrics.ndjson');
if (!existsSync(RECORTE)) { console.error('Recorte não encontrado em work/recorte/lyrics.ndjson'); process.exit(2); }

// 1) Selecionar linhas do artista (arquivo é ordenado por artista/rank: lemos em streaming)
const rows: Row[] = [];
for await (const line of createInterface({ input: createReadStream(RECORTE, 'utf8'), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const o = JSON.parse(line) as Row;
  if (o.artista === artist) rows.push(o);
}
rows.sort((a, b) => a.rank - b.rank);

// 2) Validar (guia §4 passo 1)
const problems: string[] = [];
if (rows.length === 0) problems.push('nenhuma faixa para este artista');
if (rows.length > 20) problems.push(`mais de 20 faixas (${rows.length})`);
if (new Set(rows.map((r) => r.track_id)).size !== rows.length) problems.push('track_id duplicado');
if (rows.some((r) => r.instrumental)) problems.push('faixa instrumental presente');
if (rows.some((r) => !r.plain_lyrics && !r.synced_lyrics)) problems.push('faixa sem letra');
if (problems.length) { console.error('Validação falhou:', problems); process.exit(1); }

// 3) Normalizar (mesma função usada pela API)
const artistNorm = norm(artist);
const artistSlug = slugify(artist);
const runId = `${new Date().toISOString().replace(/[-:.TZ]/g, '')}-${randomUUID().slice(0, 8)}`;

type Entry = { manifest: Record<string, unknown>; body: Buffer; key: string; sha256: string };
const entries: Entry[] = rows.map((r) => {
  const payload = Buffer.from(JSON.stringify({
    schemaVersion: 1,
    plain: r.plain_lyrics ?? null,
    synced: r.synced_lyrics ?? null,
  }), 'utf8');
  const sha256 = createHash('sha256').update(payload).digest('hex');
  const body = gzipSync(payload);
  const key = `${prefix}lyrics/v1/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}.json.gz`;
  const manifest = {
    source: 'lrclib',
    origem: r.origem,
    sourceTrackId: r.track_id,
    sourceLyricsId: r.lyrics_id,
    group: r.grupo,
    artist,
    artistNorm,
    artistDump: r.artista_dump,
    album: r.album,
    albumNorm: r.album ? norm(r.album) : null,
    title: r.titulo,
    titleNorm: norm(r.titulo),
    rank: r.rank,
    durationSec: Math.round(r.duracao_s),
    instrumental: false,
    hasPlain: !!r.plain_lyrics,
    hasSynced: !!r.synced_lyrics,
    rightsStatus: 'unknown',
    editorialStatus: 'draft',
    assets: {
      lyrics: {
        bucket: bucket(),
        key,
        url: null as string | null, // preenchido após o PUT
        sha256,
        size: body.length,
        mime: 'application/json',
        encoding: 'gzip',
        schemaVersion: 1,
      },
    },
  };
  return { manifest, body, key, sha256 };
});

const plan = {
  artista: artist,
  grupo: rows[0]!.grupo,
  faixas: rows.length,
  bytesGzip: entries.reduce((s, e) => s + e.body.length, 0),
  prefixo: prefix,
  runId,
  dryRun,
};
console.log('plano', plan);
if (dryRun) process.exit(0);

// 4) Upload das letras (pula se HEAD já existe com o mesmo sha256)
const report = { lidas: rows.length, enviadas: 0, puladas: 0, erros: 0 };
const CONCURRENCY = 4;
for (let i = 0; i < entries.length; i += CONCURRENCY) {
  await Promise.all(entries.slice(i, i + CONCURRENCY).map(async (e) => {
    try {
      const head = await headObject(e.key);
      if (head && head.metadata.sha256 === e.sha256) {
        report.puladas++;
      } else {
        await putObject(e.key, e.body, {
          contentType: 'application/json',
          contentEncoding: 'gzip',
          metadata: { schema: '1', sha256: e.sha256 },
          prefix,
        });
        report.enviadas++;
      }
      (e.manifest.assets as { lyrics: { url: string | null } }).lyrics.url = objectUrl(e.key);
    } catch (err) {
      report.erros++;
      console.error('erro ao enviar faixa', (e.manifest as { sourceTrackId: number }).sourceTrackId, (err as Error).name);
    }
  }));
}

// 5) Manifesto: local (work/manifests) + cópia no Spaces
const manifestLines = entries.map((e) => JSON.stringify({ ...e.manifest, createdAt: new Date().toISOString() })).join('\n') + '\n';
const manifestDir = join(import.meta.dirname, '..', '..', '..', 'work', 'manifests');
mkdirSync(manifestDir, { recursive: true });
const localManifest = join(manifestDir, `${artistSlug}.ndjson`);
writeFileSync(localManifest, manifestLines, 'utf8');
const manifestKey = `${prefix}manifests/${runId}/part-0001.ndjson.gz`;
const mput = await putObject(manifestKey, gzipSync(Buffer.from(manifestLines, 'utf8')), {
  contentType: 'application/x-ndjson',
  contentEncoding: 'gzip',
  metadata: { schema: '1', runId },
  prefix,
});

console.log('relatorio', { ...report, manifestLocal: localManifest, manifestKey: mput.key, manifestUrl: mput.url });
if (report.erros > 0) process.exit(1);
