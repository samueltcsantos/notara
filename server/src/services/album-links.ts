import { pool } from '../db/pool.ts';
import { ValidationError } from './artists.ts';
import { NotFoundError } from './ingest.ts';
import { albumTitleKey, cleanAlbumTitle, cleanSongTitle, gluedNumberStem, songTitleKey } from './titles.ts';

export const MAX_LINKS = 2000;

export interface LinkReport {
  linked: number; already: number; sameAlbum: number;
  noAlbum: number; noSong: number;
  missing: { album: string; title: string; reason: 'noAlbum' | 'noSong' }[];
}

/**
 * Liga músicas que JÁ existem a álbuns que JÁ existem do mesmo artista (F3.4).
 * A importação pôs cada música num só álbum (o mais frequente no LRCLIB, evitando ao vivo e coletâneas),
 * então discos como "Acústico MTV" ficaram só com as faixas que não existem em outro lugar.
 * Nunca cria música nem álbum. A faixa entra no fim do álbum, na ordem recebida; a que já está no álbum fica onde está.
 * Casamento pelas chaves do título (songTitleKey / albumTitleKey), as mesmas da importação e da limpeza.
 */
export async function linkSongsToAlbums(
  artistSlug: string, links: { album: string; title: string }[], dryRun: boolean,
): Promise<LinkReport> {
  if (!Array.isArray(links) || !links.length) throw new ValidationError('links vazio.');
  if (links.length > MAX_LINKS) throw new ValidationError(`No máximo ${MAX_LINKS} links por chamada.`);
  for (const l of links) {
    if (!l || typeof l.album !== 'string' || typeof l.title !== 'string' || !l.album.trim() || !l.title.trim()
        || l.album.length > 200 || l.title.length > 200) throw new ValidationError('Cada link precisa de album e title (até 200 caracteres).');
  }
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ar = await c.query('SELECT id, name FROM artists WHERE slug = $1 FOR UPDATE', [artistSlug]);
    if (!ar.rowCount) throw new NotFoundError('Artista não encontrado.');
    const { id: artistId, name: artistName } = ar.rows[0] as { id: string; name: string };

    const albums = new Map<string, string>();
    for (const a of (await c.query('SELECT id, title FROM albums WHERE artist_id = $1 ORDER BY created_at, id', [artistId])).rows) {
      const k = albumTitleKey(a.title as string);
      if (!albums.has(k)) albums.set(k, a.id as string);
    }
    const songs = new Map<string, string>();
    for (const s of (await c.query('SELECT id, title, title_key FROM songs WHERE primary_artist_id = $1 ORDER BY created_at, id', [artistId])).rows) {
      const k = (s.title_key as string | null) ?? songTitleKey(s.title as string, artistName);
      if (!songs.has(k)) songs.set(k, s.id as string);
    }
    const present = new Set<string>(); // "album:song" já no catálogo
    for (const t of (await c.query(
      `SELECT at.album_id, at.song_id FROM album_tracks at JOIN albums al ON al.id = at.album_id WHERE al.artist_id = $1`, [artistId])).rows) {
      present.add(`${t.album_id}:${t.song_id}`);
    }

    const rep: LinkReport = { linked: 0, already: 0, sameAlbum: 0, noAlbum: 0, noSong: 0, missing: [] };
    for (const l of links) {
      const albumId = albums.get(albumTitleKey(cleanAlbumTitle(l.album, artistName)));
      if (!albumId) { rep.noAlbum++; rep.missing.push({ ...l, reason: 'noAlbum' }); continue; }
      const key = songTitleKey(cleanSongTitle(l.title, artistName), artistName);
      const stem = gluedNumberStem(key);
      const songId = songs.get(key) ?? (stem ? songs.get(stem) : undefined);
      if (!songId) { rep.noSong++; rep.missing.push({ ...l, reason: 'noSong' }); continue; }
      const pair = `${albumId}:${songId}`;
      if (present.has(pair)) { rep.already++; continue; }
      present.add(pair);
      rep.linked++;
      if (!dryRun) {
        await c.query(
          `INSERT INTO album_tracks (album_id, song_id, disc_number, track_number)
           SELECT $1, $2, 1, COALESCE(MAX(track_number), 0) + 1 FROM album_tracks WHERE album_id = $1 AND disc_number = 1
           ON CONFLICT (album_id, song_id) DO NOTHING`, [albumId, songId]);
      }
    }
    await c.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    rep.missing = rep.missing.slice(0, 50);
    return rep;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally { c.release(); }
}
