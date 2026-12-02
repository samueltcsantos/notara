// Importa UM artista por vez, SOMENTE via API REST do servidor (nenhum acesso direto ao Postgres/Spaces).
// Fonte: docs/data-model/artist-shortlist.csv (catálogo) + work/lrclib.sqlite3 (letras, somente leitura).
// Uso:
//   node --import tsx scripts/ingest/import-artist.ts --artist "Legião Urbana" [--api http://localhost:3000] [--limit N] [--dry-run]
// Token: INGEST_API_TOKEN (ambiente ou server/.env). Nunca é impresso.
import '../../src/config/env.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const artistName = opt('artist');
const api = (opt('api') ?? process.env.NOTARA_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const limit = opt('limit') ? Number(opt('limit')) : Infinity;
const dryRun = args.includes('--dry-run');
const token = process.env.INGEST_API_TOKEN ?? '';
if (!artistName) { console.error('Informe --artist "Nome"'); process.exit(2); }
if (!dryRun && token.length < 24) { console.error('INGEST_API_TOKEN ausente (mín. 24 caracteres).'); process.exit(2); }

const root = join(import.meta.dirname, '..', '..', '..');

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

const [head, ...data] = parseCsv(readFileSync(join(root, 'docs/data-model/artist-shortlist.csv'), 'utf8').replace(/^﻿/, ''));
const tracks = data.filter((r) => r.length === head!.length)
  .map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])))
  .filter((r) => r.artista === artistName)
  .sort((a, b) => +a.rank! - +b.rank!)
  .slice(0, limit);
if (!tracks.length) { console.error(`Artista não encontrado no recorte: ${artistName}`); process.exit(1); }

const dumpPath = join(root, 'work/lrclib.sqlite3');
if (!existsSync(dumpPath)) { console.error('work/lrclib.sqlite3 não encontrado (necessário para as letras).'); process.exit(1); }
const dump = new DatabaseSync(dumpPath, { readOnly: true });
const lyricStmt = dump.prepare(
  `SELECT l.id, l.plain_lyrics, l.synced_lyrics FROM tracks t JOIN lyrics l ON l.id = t.last_lyrics_id WHERE t.id = ?`);

async function call(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${api}/api/v1/ingest${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`${res.status} ${path}: ${json.error ?? ''} ${json.message ?? ''}`);
  return { status: res.status, json };
}

console.log({ artista: artistName, faixas: tracks.length, api, dryRun });
if (dryRun) process.exit(0);

const rep = { artista: '', albuns: 0, musicas: 0, letrasCriadas: 0, letrasAtualizadas: 0, semLetra: 0, erros: 0 };
const a = await call('/artists', { name: artistName, countryCode: tracks[0]!.grupo === 'Artistas brasileiros' ? 'BR' : undefined });
const artistSlug = a.json.slug as string;
rep.artista = artistSlug;

const albumSlugs = new Map<string, string>();
const nextTrack = new Map<string, number>();
for (const t of tracks) {
  try {
    const albumTitle = (t.album ?? '').trim() || 'Faixas avulsas';
    let albumSlug = albumSlugs.get(albumTitle);
    if (!albumSlug) {
      albumSlug = (await call(`/artists/${artistSlug}/albums`, { title: albumTitle })).json.slug as string;
      albumSlugs.set(albumTitle, albumSlug); rep.albuns++;
    }
    const n = (nextTrack.get(albumSlug) ?? 0) + 1; nextTrack.set(albumSlug, n);
    const song = (await call(`/artists/${artistSlug}/albums/${albumSlug}/tracks`, {
      title: t.titulo, durationSeconds: Math.round(+t.duracao_s!) || undefined, trackNumber: n,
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
  }
}
console.log('relatório', rep);
process.exit(rep.erros ? 1 : 0);
