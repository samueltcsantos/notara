// Consultas do catálogo usadas pela API pública (/api/v1) e pelos endpoints internos do site (/dados/*).
// Regra: só entra o que está 'published'. Letra passa pelo gate de direitos de lyrics.ts (SHOW_DRAFT).
import { pool } from '../db/pool.ts';
import { getSongLyrics, plainTextOf, lrcTextOf } from './lyrics.ts';

export interface Page { page: number; size: number }

export function parsePage(q: Record<string, unknown>, maxSize = 50): Page {
  const page = Math.max(1, Math.floor(Number(q.page)) || 1);
  const size = Math.min(maxSize, Math.max(1, Math.floor(Number(q.size)) || 20));
  return { page, size };
}

const N = (c: string) => `immutable_unaccent(lower(${c}))`;

export async function search(q: string, limit = 20) {
  const p = [`%${q.trim().toLowerCase()}%`];
  const [artists, albums, songs] = await Promise.all([
    pool.query(
      `SELECT name, slug FROM artists WHERE status = 'published' AND ${N('name')} LIKE immutable_unaccent($1) ORDER BY name LIMIT ${limit}`,
      p,
    ),
    pool.query(
      `SELECT al.title, al.slug, ar.name AS artist, ar.slug AS artist_slug
         FROM albums al JOIN artists ar ON ar.id = al.artist_id
        WHERE al.status = 'published' AND ar.status = 'published' AND ${N('al.title')} LIKE immutable_unaccent($1)
        ORDER BY al.title LIMIT ${limit}`,
      p,
    ),
    pool.query(
      `SELECT s.id, s.title, s.slug, ar.name AS artist, ar.slug AS artist_slug
         FROM songs s JOIN artists ar ON ar.id = s.primary_artist_id
        WHERE s.status = 'published' AND ar.status = 'published' AND ${N('s.title')} LIKE immutable_unaccent($1)
        ORDER BY s.title LIMIT ${limit}`,
      p,
    ),
  ]);
  return { artists: artists.rows, albums: albums.rows, songs: songs.rows };
}

export async function listArtists({ page, size }: Page) {
  const [rows, total] = await Promise.all([
    pool.query(
      `SELECT ar.id, ar.name, ar.slug, ar.country_code, ar.image_key IS NOT NULL AS has_photo
         FROM artists ar WHERE ar.status = 'published' ORDER BY ar.name LIMIT $1 OFFSET $2`,
      [size, (page - 1) * size],
    ),
    pool.query<{ n: string }>(`SELECT count(*) n FROM artists WHERE status = 'published'`),
  ]);
  return { items: rows.rows, total: Number(total.rows[0]!.n) };
}

export async function getArtist(slug: string) {
  const r = await pool.query(
    `SELECT id, name, slug, bio, country_code, image_key IS NOT NULL AS has_photo
       FROM artists WHERE slug = $1 AND status = 'published'`,
    [slug],
  );
  return r.rows[0] ?? null;
}

export async function artistSongs(artistId: string, { page, size }: Page) {
  const [rows, total] = await Promise.all([
    pool.query(
      `SELECT s.id, s.title, s.slug, s.duration_seconds, s.is_instrumental,
              EXISTS (SELECT 1 FROM lyrics l WHERE l.song_id = s.id AND l.editorial_status = 'published') AS has_lyrics
         FROM songs s WHERE s.primary_artist_id = $1 AND s.status = 'published'
        ORDER BY s.title LIMIT $2 OFFSET $3`,
      [artistId, size, (page - 1) * size],
    ),
    pool.query<{ n: string }>(`SELECT count(*) n FROM songs WHERE primary_artist_id = $1 AND status = 'published'`, [artistId]),
  ]);
  return { items: rows.rows, total: Number(total.rows[0]!.n) };
}

export async function getAlbum(artistSlug: string, albumSlug: string) {
  const al = await pool.query(
    `SELECT al.id, al.title, al.slug, al.album_type, al.release_date, ar.slug AS artist_slug, ar.name AS artist_name
       FROM albums al JOIN artists ar ON ar.id = al.artist_id
      WHERE ar.slug = $1 AND al.slug = $2 AND al.status = 'published' AND ar.status = 'published'`,
    [artistSlug, albumSlug],
  );
  const album = al.rows[0];
  if (!album) return null;
  const tracks = await pool.query(
    `SELECT s.id, s.title, s.slug, at.disc_number, at.track_number, s.duration_seconds, s.is_instrumental,
            EXISTS (SELECT 1 FROM lyrics l WHERE l.song_id = s.id AND l.editorial_status = 'published') AS has_lyrics
       FROM album_tracks at JOIN songs s ON s.id = at.song_id
      WHERE at.album_id = $1 AND s.status = 'published'
      ORDER BY at.disc_number, at.track_number`,
    [album.id],
  );
  return { ...album, tracks: tracks.rows };
}

export async function getSong(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = await pool.query(
    `SELECT s.id, s.title, s.slug, s.duration_seconds, s.is_instrumental, ar.slug AS artist_slug, ar.name AS artist_name,
            EXISTS (SELECT 1 FROM lyrics l WHERE l.song_id = s.id AND l.editorial_status = 'published') AS has_lyrics
       FROM songs s JOIN artists ar ON ar.id = s.primary_artist_id
      WHERE s.id = $1 AND s.status = 'published' AND ar.status = 'published'`,
    [id],
  );
  const song = r.rows[0];
  if (!song) return null;
  const albums = await pool.query(
    `SELECT al.title, al.slug FROM album_tracks at JOIN albums al ON al.id = at.album_id
      WHERE at.song_id = $1 AND al.status = 'published' ORDER BY al.title`,
    [id],
  );
  return { ...song, albums: albums.rows };
}

/** Letra em texto e LRC. null quando não há letra publicada (ou ainda sob revisão de direitos). */
export async function songLyrics(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const ly = await getSongLyrics(id);
  if (!ly) return null;
  return {
    songId: ly.songId,
    plain: plainTextOf(ly.content),
    synced: lrcTextOf(ly.content),
  };
}
