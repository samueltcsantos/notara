// Semeia catálogo (artistas/álbuns/músicas/faixas) a partir de docs/data-model/artist-shortlist.csv
// e, se o dump local existir (somente leitura), as letras. Tudo entra como rights=unknown, editorial=draft.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pool } from '../src/db/pool.ts';
import { slugify } from '../src/slug.ts';

const root = join(import.meta.dirname, '..', '..');
const csv = readFileSync(join(root, 'docs/data-model/artist-shortlist.csv'), 'utf8').replace(/^﻿/, '');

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
const [head, ...data] = parseCsv(csv);
const rows = data.filter((r) => r.length === head!.length).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));

const dumpPath = join(root, 'work/lrclib.sqlite3');
const dump = existsSync(dumpPath) ? new DatabaseSync(dumpPath, { readOnly: true }) : null;
const lyricStmt = dump?.prepare(
  `SELECT l.id, l.plain_lyrics, l.synced_lyrics FROM tracks t JOIN lyrics l ON l.id = t.last_lyrics_id WHERE t.id = ?`);
if (!dump) console.log('dump não encontrado: semeando sem letras');

const group = new Map<string, typeof rows>();
for (const r of rows) (group.get(r.artista!) ?? group.set(r.artista!, []).get(r.artista!)!).push(r);

const c = await pool.connect();
let nA = 0, nAl = 0, nS = 0, nL = 0;
try {
  await c.query('BEGIN');
  for (const [name, tracks] of group) {
    const grp = tracks[0]!.grupo;
    const a = await c.query(
      `INSERT INTO artists(name, slug, country_code) VALUES ($1,$2,$3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [name, slugify(name), grp === 'Artistas brasileiros' ? 'BR' : null]);
    const artistId = a.rows[0].id; nA++;
    const albumIds = new Map<string, string>(); const nextTrack = new Map<string, number>();
    for (const t of tracks.sort((x, y) => +x.rank! - +y.rank!)) {
      const albumTitle = (t.album || '').trim() || 'Faixas avulsas';
      let albumId = albumIds.get(albumTitle);
      if (!albumId) {
        albumId = (await c.query(
          `INSERT INTO albums(artist_id, title, slug) VALUES ($1,$2,$3)
           ON CONFLICT (artist_id, slug) DO UPDATE SET title = EXCLUDED.title RETURNING id`,
          [artistId, albumTitle, slugify(albumTitle)])).rows[0].id as string;
        albumIds.set(albumTitle, albumId); nAl++;
      }
      // slug da música único por artista: sufixo com track id em colisão
      let slug = slugify(t.titulo!);
      const clash = await c.query('SELECT 1 FROM songs WHERE primary_artist_id=$1 AND slug=$2 AND source_id IS DISTINCT FROM $3', [artistId, slug, t.lrclib_track_id]);
      if (clash.rowCount) slug += '-' + t.lrclib_track_id;
      const s = await c.query(
        `INSERT INTO songs(title, slug, primary_artist_id, duration_seconds, source_name, source_id)
         VALUES ($1,$2,$3,$4,'lrclib',$5)
         ON CONFLICT (source_name, source_id) DO UPDATE SET title = EXCLUDED.title RETURNING id`,
        [t.titulo, slug, artistId, Math.round(+t.duracao_s!) || null, t.lrclib_track_id]);
      const songId = s.rows[0].id as string; nS++;
      const n = (nextTrack.get(albumId) ?? 0) + 1; nextTrack.set(albumId, n);
      await c.query(
        `INSERT INTO album_tracks(album_id, song_id, track_number) VALUES ($1,$2,$3)
         ON CONFLICT DO NOTHING`, [albumId, songId, n]);
      const ly = lyricStmt?.get(+t.lrclib_track_id!) as { id: number; plain_lyrics: string | null; synced_lyrics: string | null } | undefined;
      if (ly && (ly.plain_lyrics || ly.synced_lyrics)) {
        await c.query(
          `INSERT INTO lyrics(song_id, plain_text, synced_text, source_name, source_id)
           VALUES ($1,$2,$3,'lrclib',$4) ON CONFLICT (song_id, version_number) DO NOTHING`,
          [songId, ly.plain_lyrics, ly.synced_lyrics, String(ly.id)]);
        nL++;
      }
    }
  }
  await c.query('COMMIT');
  console.log({ artistas: nA, albuns: nAl, musicas: nS, letras: nL });
} catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); await pool.end(); }
