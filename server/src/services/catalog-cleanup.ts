import type { PoolClient } from 'pg';
import { pool } from '../db/pool.ts';
import { slugify } from '../slug.ts';
import {
  albumTitleKey, cleanAlbumTitle, cleanSongTitle, gluedNumberStem, hasAccent, mergeSpelling, songTitleKey, titlePenalty,
} from './titles.ts';

// Limpeza do catálogo já importado (QA 2026-12-06, problema 1). Por artista, numa transação:
//  1. título da música sem lixo de arquivo; mesma chave (songTitleKey) = mesma música -> junta as duplicatas
//     ("Eu Sei" + "Eu Sei10", "Tédio (com um T bem grande pra você)" + "Tédio (Com Um T Bem Grande Pra").
//     Fica a música com o melhor título; a melhor letra (sincronizada > texto) passa para ela; as outras saem.
//  2. álbum sem "Artista_" e sem "_"; mesma chave (albumTitleKey) = mesmo álbum -> junta as faixas no maior.
//  3. renumera as faixas dos álbuns mexidos e apaga álbum que ficou vazio por causa da limpeza.
// Sem `apply`, tudo roda e é desfeito (ROLLBACK): o relatório mostra exatamente o que seria feito.

export interface CleanupReport {
  artist: string;
  songsBefore: number;
  songsMerged: { kept: string; removed: string[]; lyricsFrom: string | null }[];
  songsRetitled: { from: string; to: string; slugFrom: string; slugTo: string }[];
  albumsMerged: { kept: string; removed: string[] }[];
  albumsRetitled: { from: string; to: string }[];
  albumsDeletedEmpty: string[];
}

interface SongRow {
  id: string; title: string; slug: string; duration_seconds: number | null; created_at: Date;
  lyrics_id: string | null; has_plain: boolean | null; has_synced: boolean | null;
}
interface AlbumRow { id: string; title: string; slug: string; n: number; cover_key: string | null; created_at: Date }

const lyricsRank = (s: SongRow) => (s.has_synced ? 2 : 0) + (s.has_plain ? 1 : 0);

async function renumber(c: PoolClient, albumIds: Iterable<string>) {
  for (const id of albumIds) {
    // Duas etapas (negativo e depois positivo) por causa do UNIQUE (album_id, disc_number, track_number).
    await c.query(
      `UPDATE album_tracks t SET track_number = -x.rn FROM (
         SELECT id, ROW_NUMBER() OVER (PARTITION BY disc_number ORDER BY track_number, id) rn FROM album_tracks WHERE album_id = $1
       ) x WHERE t.id = x.id`, [id]);
    await c.query('UPDATE album_tracks SET track_number = -track_number WHERE album_id = $1', [id]);
  }
}

export async function cleanArtist(c: PoolClient, artistId: string): Promise<CleanupReport> {
  const artist = (await c.query('SELECT name, slug FROM artists WHERE id = $1 FOR UPDATE', [artistId])).rows[0] as { name: string; slug: string };
  const rep: CleanupReport = { artist: artist.slug, songsBefore: 0, songsMerged: [], songsRetitled: [], albumsMerged: [], albumsRetitled: [], albumsDeletedEmpty: [] };
  const touchedAlbums = new Set<string>();

  // ---------- 1. Músicas ----------
  const songs = (await c.query<SongRow>(
    `SELECT s.id, s.title, s.slug, s.duration_seconds, s.created_at, l.id lyrics_id, l.has_plain, l.has_synced
       FROM songs s LEFT JOIN lyrics l ON l.song_id = s.id AND l.version_number = 1
      WHERE s.primary_artist_id = $1 ORDER BY s.created_at, s.id`, [artistId])).rows;
  rep.songsBefore = songs.length;
  const clean = new Map(songs.map((s) => [s.id, cleanSongTitle(s.title, artist.name)]));
  const groups = new Map<string, SongRow[]>();
  for (const s of songs) {
    const k = songTitleKey(clean.get(s.id)!, artist.name);
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  for (const k of [...groups.keys()]) {                        // "eu sei10" entra em "eu sei" se ela existir
    const stem = gluedNumberStem(k);
    if (stem && stem !== k && groups.has(stem)) { groups.get(stem)!.push(...groups.get(k)!); groups.delete(k); }
  }
  const keys = new Set(songs.map((s) => songTitleKey(clean.get(s.id)!, artist.name)));
  const usedSlugs = new Set(songs.map((s) => s.slug));

  for (const [key, g] of groups) {
    const accent = g.some((s) => hasAccent(clean.get(s.id)!));
    const ranked = [...g].sort((a, b) =>
      titlePenalty(clean.get(a.id)!, keys, artist.name, accent) - titlePenalty(clean.get(b.id)!, keys, artist.name, accent)
      || a.created_at.getTime() - b.created_at.getTime());
    const keep = ranked[0]!;
    const others = ranked.slice(1);
    if (others.length) {
      const best = [...g].sort((a, b) => lyricsRank(b) - lyricsRank(a) || (a.id === keep.id ? -1 : b.id === keep.id ? 1 : 0))[0]!;
      const lyricsFrom = best.id !== keep.id && best.lyrics_id && lyricsRank(best) > lyricsRank(keep) ? best : null;
      if (lyricsFrom) {
        await c.query('DELETE FROM lyrics WHERE song_id = $1', [keep.id]);
        await c.query('UPDATE lyrics SET song_id = $2, updated_at = now() WHERE song_id = $1 AND version_number = 1', [lyricsFrom.id, keep.id]);
      }
      const dur = keep.duration_seconds ?? others.find((o) => o.duration_seconds)?.duration_seconds ?? null;
      for (const o of others) {
        (await c.query<{ album_id: string }>('SELECT album_id FROM album_tracks WHERE song_id = $1', [o.id])).rows.forEach((r) => touchedAlbums.add(r.album_id));
        await c.query('DELETE FROM songs WHERE id = $1', [o.id]);   // CASCADE: album_tracks, lyrics, song_artists
        usedSlugs.delete(o.slug);
      }
      if (dur !== keep.duration_seconds) await c.query('UPDATE songs SET duration_seconds = $2 WHERE id = $1', [keep.id, dur]);
      rep.songsMerged.push({ kept: keep.slug, removed: others.map((o) => o.slug), lyricsFrom: lyricsFrom?.slug ?? null });
    }
    const title = clean.get(keep.id)!;
    let slug = keep.slug;
    if (title !== keep.title) {
      const want = slugify(title);
      if (want !== keep.slug && !usedSlugs.has(want)) { usedSlugs.delete(keep.slug); usedSlugs.add(want); slug = want; }
      rep.songsRetitled.push({ from: keep.title, to: title, slugFrom: keep.slug, slugTo: slug });
    }
    await c.query('UPDATE songs SET title = $2, slug = $3, title_key = $4, updated_at = CASE WHEN title <> $2 THEN now() ELSE updated_at END WHERE id = $1',
      [keep.id, title, slug, key]);
  }

  // ---------- 2. Álbuns ----------
  const albums = (await c.query<AlbumRow>(
    `SELECT al.id, al.title, al.slug, al.cover_key, al.created_at, (SELECT count(*)::int FROM album_tracks t WHERE t.album_id = al.id) n
       FROM albums al WHERE al.artist_id = $1 ORDER BY al.created_at, al.id`, [artistId])).rows;
  const ag = new Map<string, AlbumRow[]>();
  for (const a of albums) {
    const k = albumTitleKey(cleanAlbumTitle(a.title, artist.name));
    ag.set(k, [...(ag.get(k) ?? []), a]);
  }
  for (const g of ag.values()) {
    const keep = [...g].sort((a, b) => b.n - a.n || Number(!!b.cover_key) - Number(!!a.cover_key) || a.created_at.getTime() - b.created_at.getTime())[0]!;
    const others = g.filter((a) => a.id !== keep.id);
    for (const o of others) {
      await c.query(
        `INSERT INTO album_tracks (album_id, song_id, disc_number, track_number)
         SELECT $1, t.song_id, t.disc_number, 10000 + ROW_NUMBER() OVER (ORDER BY t.disc_number, t.track_number)
           FROM album_tracks t WHERE t.album_id = $2
         ON CONFLICT (album_id, song_id) DO NOTHING`, [keep.id, o.id]);
      await c.query('DELETE FROM albums WHERE id = $1', [o.id]);
      touchedAlbums.add(keep.id);
    }
    if (others.length) rep.albumsMerged.push({ kept: keep.slug, removed: others.map((o) => o.slug) });
    // Título: limpo; se uma grafia do grupo tem acento e a escolhida não, junta acento + caixa ("Que País É Este").
    let title = cleanAlbumTitle(keep.title, artist.name);
    const accented = g.map((a) => cleanAlbumTitle(a.title, artist.name)).find(hasAccent);
    if (accented && !hasAccent(title)) title = mergeSpelling(title, accented) ?? title;
    if (title !== keep.title) {
      await c.query('UPDATE albums SET title = $2, updated_at = now() WHERE id = $1', [keep.id, title]);  // slug não muda (§8)
      rep.albumsRetitled.push({ from: keep.title, to: title });
    }
  }

  // ---------- 3. Faixas e álbuns vazios ----------
  const alive: string[] = [];
  for (const id of touchedAlbums) {
    const r = await c.query<{ slug: string; n: number }>(
      'SELECT slug, (SELECT count(*)::int FROM album_tracks WHERE album_id = $1) n FROM albums WHERE id = $1', [id]);
    if (!r.rowCount) continue;
    if (r.rows[0]!.n === 0) { await c.query('DELETE FROM albums WHERE id = $1', [id]); rep.albumsDeletedEmpty.push(r.rows[0]!.slug); }
    else alive.push(id);
  }
  await renumber(c, alive);
  return rep;
}

/** Roda a limpeza de um artista numa transação própria. Sem apply, desfaz no fim (simulação exata). */
export async function cleanArtistBySlug(slug: string, apply: boolean): Promise<CleanupReport | null> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const a = await c.query<{ id: string }>('SELECT id FROM artists WHERE slug = $1', [slug]);
    if (!a.rowCount) { await c.query('ROLLBACK'); return null; }
    const rep = await cleanArtist(c, a.rows[0]!.id);
    await c.query(apply ? 'COMMIT' : 'ROLLBACK');
    return rep;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally { c.release(); }
}
