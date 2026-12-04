// Importa UM artista por vez, SOMENTE via API REST do servidor (nenhum acesso direto ao Postgres/Spaces).
// Fontes:
//   padrão  : docs/data-model/artist-shortlist.csv (recorte de 20 por artista, posição = rank)
//   --full  : work/full/<slug-do-artista>.csv (todas as músicas; gerado por work/full_catalog.py). Sem trackNumber:
//             o servidor põe música nova no fim do álbum e mantém a posição de quem já existe.
//   Letras  : work/lrclib.sqlite3 (somente leitura).
// Uso:
//   node --import tsx scripts/ingest/import-artist.ts --artist "Legião Urbana" [--full] [--api URL] [--limit N]
//        [--concurrency 4] [--dry-run]
// Token: INGEST_API_TOKEN (ambiente ou server/.env). Nunca é impresso.
// Falhas transitórias (rede, 5xx, servidor reiniciando no deploy) são repetidas com espera crescente.
import '../../src/config/env.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const artistName = opt('artist');
const api = (opt('api') ?? process.env.NOTARA_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const limit = opt('limit') ? Number(opt('limit')) : Infinity;
const full = args.includes('--full');
const concurrency = Math.max(1, Math.min(16, Number(opt('concurrency') ?? (full ? 4 : 1))));
const dryRun = args.includes('--dry-run');
const token = process.env.INGEST_API_TOKEN ?? '';
if (!artistName) { console.error('Informe --artist "Nome"'); process.exit(2); }
if (!dryRun && token.length < 24) { console.error('INGEST_API_TOKEN ausente (mín. 24 caracteres).'); process.exit(2); }

const root = join(import.meta.dirname, '..', '..', '..');
// Mesmo slug do work/full_catalog.py (nome do arquivo CSV).
const fileSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const csvPath = full ? join(root, 'work', 'full', `${fileSlug(artistName)}.csv`) : join(root, 'docs/data-model/artist-shortlist.csv');
if (!existsSync(csvPath)) { console.error(`CSV não encontrado: ${csvPath}${full ? ' (rode work/full_catalog.py --artist ...)' : ''}`); process.exit(1); }
const [head, ...data] = parseCsv(readFileSync(csvPath, 'utf8').replace(/^﻿/, ''));
const tracks = data.filter((r) => r.length === head!.length)
  .map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])))
  .filter((r) => r.artista === artistName)
  .sort((a, b) => +a.rank! - +b.rank!)
  .slice(0, limit);
if (!tracks.length) { console.error(`Artista não encontrado em ${csvPath}: ${artistName}`); process.exit(1); }

const dumpPath = join(root, 'work/lrclib.sqlite3');
if (!existsSync(dumpPath)) { console.error('work/lrclib.sqlite3 não encontrado (necessário para as letras).'); process.exit(1); }
const dump = new DatabaseSync(dumpPath, { readOnly: true });
const lyricStmt = dump.prepare(
  `SELECT l.id, l.plain_lyrics, l.synced_lyrics FROM tracks t JOIN lyrics l ON l.id = t.last_lyrics_id WHERE t.id = ?`);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function call(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  for (let attempt = 1; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await fetch(`${api}/internal/ingest${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      if (attempt >= 6) throw new Error(`rede ${path}: ${(e as Error).message}`);
    }
    if (res && res.status < 500) {
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(`${res.status} ${path}: ${json.error ?? ''} ${json.message ?? ''}`);
      return { status: res.status, json };
    }
    if (res && attempt >= 6) throw new Error(`${res.status} ${path}`);
    await sleep(Math.min(30_000, 1000 * 2 ** attempt)); // 2s, 4s, 8s, 16s, 30s (cobre o reinício do deploy)
  }
}

console.log({ artista: artistName, modo: full ? 'completo' : 'recorte', faixas: tracks.length, api, concurrency, dryRun });
if (dryRun) process.exit(0);

const rep = { artista: '', albuns: 0, musicas: 0, letrasCriadas: 0, letrasAtualizadas: 0, semLetra: 0, erros: 0 };
const a = await call('/artists', { name: artistName, countryCode: tracks[0]!.grupo === 'Artistas brasileiros' ? 'BR' : undefined });
const artistSlug = a.json.slug as string;
rep.artista = artistSlug;

// 1) Álbuns (sequencial: poucos, e evita corrida na criação)
const albumSlugs = new Map<string, string>();
for (const t of tracks) {
  const title = (t.album ?? '').trim() || 'Faixas avulsas';
  if (albumSlugs.has(title)) continue;
  try {
    albumSlugs.set(title, (await call(`/artists/${artistSlug}/albums`, { title })).json.slug as string);
    rep.albuns++;
  } catch (e) { rep.erros++; console.error('erro no álbum', title, (e as Error).message); }
}

// 2) Músicas + letras (em paralelo; o servidor serializa por artista o que precisa)
const nextTrack = new Map<string, number>();
const jobs = tracks.map((t) => {
  const albumSlug = albumSlugs.get((t.album ?? '').trim() || 'Faixas avulsas');
  let trackNumber: number | undefined;
  if (!full && albumSlug) { trackNumber = (nextTrack.get(albumSlug) ?? 0) + 1; nextTrack.set(albumSlug, trackNumber); }
  return { t, albumSlug, trackNumber };
});
let done = 0;
async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { t, albumSlug, trackNumber } = job;
    try {
      if (!albumSlug) throw new Error('álbum não criado');
      const song = (await call(`/artists/${artistSlug}/albums/${albumSlug}/tracks`, {
        title: t.titulo, durationSeconds: Math.round(+t.duracao_s!) || undefined, trackNumber,
        source: { name: 'lrclib', id: t.lrclib_track_id },
      })).json;
      rep.musicas++;
      const ly = lyricStmt.get(+t.lrclib_track_id!) as { id: number; plain_lyrics: string | null; synced_lyrics: string | null } | undefined;
      if (!ly || (!ly.plain_lyrics && !ly.synced_lyrics)) { rep.semLetra++; continue; }
      const r = await call(`/songs/${song.id as string}/lyrics`, {
        plain: ly.plain_lyrics ?? undefined, synced: ly.synced_lyrics ?? undefined,
        sourceName: 'lrclib', sourceId: String(ly.id),
      });
      if (r.status === 201) rep.letrasCriadas++; else rep.letrasAtualizadas++;
    } catch (e) {
      rep.erros++;
      console.error('erro na faixa', t.lrclib_track_id, (e as Error).message);
    } finally {
      if (++done % 50 === 0) console.log(`  ${done}/${tracks.length}`);
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
console.log('relatório', rep);
process.exit(rep.erros ? 1 : 0);
