import { readFileSync } from 'node:fs';
import { pool } from '../db/pool.ts';
import { slugify } from '../slug.ts';

// Registra no Postgres o que o manifesto descreve. Lê SOMENTE o manifesto (nunca o texto da letra).
// Idempotente: reexecutar o mesmo manifesto não altera contagens.
export interface ManifestLine {
  source: 'lrclib';
  sourceTrackId: number;
  sourceLyricsId: number | null;
  group: string;
  artist: string;
  album: string | null;
  title: string;
  durationSec: number;
  hasPlain: boolean;
  hasSynced: boolean;
  assets: { lyrics: { bucket: string; key: string; url: string; sha256: string; size: number } };
}

export interface RegisterReport { artistas: number; albuns: number; musicas: number; letras: number; linhas: number }

export function parseManifest(text: string): ManifestLine[] {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as ManifestLine);
}

export async function registerManifestFile(path: string): Promise<RegisterReport> {
  return registerManifest(parseManifest(readFileSync(path, 'utf8')));
}

export async function registerManifest(lines: ManifestLine[]): Promise<RegisterReport> {
  const rep: RegisterReport = { artistas: 0, albuns: 0, musicas: 0, letras: 0, linhas: lines.length };
  if (!lines.length) return rep;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // Agrupa por artista para manter a ordem de rank dentro de cada um.
    const byArtist = new Map<string, ManifestLine[]>();
    for (const l of lines) (byArtist.get(l.artist) ?? byArtist.set(l.artist, []).get(l.artist)!).push(l);

    for (const [artistName, tracks] of byArtist) {
      // Regra da lista-semente: artistas do grupo brasileiro recebem país BR.
      const country = tracks[0]!.group === 'Artistas brasileiros' ? 'BR' : null;
      const a = await c.query(
        `INSERT INTO artists (name, slug, country_code) VALUES ($1,$2,$3)
         ON CONFLICT (slug) DO UPDATE SET updated_at = now() RETURNING id`,
        [artistName, slugify(artistName), country],
      );
      const artistId: string = a.rows[0].id;
      rep.artistas++;

      const albumIds = new Map<string, string>();
      const nextTrack = new Map<string, number>();
      for (const t of tracks) {
        const albumTitle = (t.album ?? '').trim() || 'Faixas avulsas';
        let albumId = albumIds.get(albumTitle);
        if (!albumId) {
          albumId = (await c.query(
            `INSERT INTO albums (artist_id, title, slug) VALUES ($1,$2,$3)
             ON CONFLICT (artist_id, slug) DO UPDATE SET title = EXCLUDED.title RETURNING id`,
            [artistId, albumTitle, slugify(albumTitle)],
          )).rows[0].id as string;
          albumIds.set(albumTitle, albumId);
          rep.albuns++;
        }

        // Slug da música único por artista; em colisão com outra faixa, sufixo com o id de origem.
        let slug = slugify(t.title);
        const clash = await c.query(
          `SELECT 1 FROM songs WHERE primary_artist_id=$1 AND slug=$2
             AND (source_name IS DISTINCT FROM $3 OR source_id IS DISTINCT FROM $4)`,
          [artistId, slug, t.source, String(t.sourceTrackId)],
        );
        if (clash.rowCount) slug += `-${t.sourceTrackId}`;

        const s = await c.query(
          `INSERT INTO songs (title, slug, primary_artist_id, duration_seconds, source_name, source_id)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (source_name, source_id) DO UPDATE SET title = EXCLUDED.title, duration_seconds = EXCLUDED.duration_seconds
           RETURNING id`,
          [t.title, slug, artistId, Math.round(t.durationSec) || null, t.source, String(t.sourceTrackId)],
        );
        const songId: string = s.rows[0].id;
        rep.musicas++;

        const n = (nextTrack.get(albumId) ?? 0) + 1;
        nextTrack.set(albumId, n);
        await c.query(
          `INSERT INTO album_tracks (album_id, song_id, track_number) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
          [albumId, songId, n],
        );

        const ly = t.assets.lyrics;
        await c.query(
          `INSERT INTO lyrics (song_id, version_number, language_code, source_name, source_id,
                               has_plain, has_synced, content_key, content_url, content_sha256, content_size,
                               rights_status, editorial_status)
           VALUES ($1,1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,'unknown','draft')
           ON CONFLICT (song_id, version_number) DO UPDATE SET
             content_key = EXCLUDED.content_key, content_url = EXCLUDED.content_url,
             content_sha256 = EXCLUDED.content_sha256, content_size = EXCLUDED.content_size,
             has_plain = EXCLUDED.has_plain, has_synced = EXCLUDED.has_synced, updated_at = now()`,
          [songId, t.source, String(t.sourceLyricsId ?? ''), t.hasPlain, t.hasSynced, ly.key, ly.url, ly.sha256, ly.size],
        );
        rep.letras++;
      }
    }
    await c.query('COMMIT');
    return rep;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
