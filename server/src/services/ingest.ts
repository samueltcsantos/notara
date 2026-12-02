import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pool } from '../db/pool.ts';
import { slugify } from '../slug.ts';
import { putObject, objectUrl, NOTARA_PREFIX } from '../storage/spaces.ts';
import { ValidationError } from './artists.ts';

// Escrita do catálogo via REST (usada pelo script de importação). Tudo idempotente (upsert por chave natural).
// Letras SEMPRE entram rights_status=unknown / editorial_status=draft: o cliente não escolhe publicar.

export class NotFoundError extends Error {}

const text = (v: unknown, max: number, field: string, required = true): string | null => {
  if (v === undefined || v === null || v === '') {
    if (required) throw new ValidationError(`Campo obrigatório: ${field}`);
    return null;
  }
  if (typeof v !== 'string') throw new ValidationError(`Campo inválido: ${field}`);
  const t = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (!t && required) throw new ValidationError(`Campo obrigatório: ${field}`);
  return t ? t.slice(0, max) : null;
};
const int = (v: unknown, min: number, max: number, field: string, required = false): number | null => {
  if (v === undefined || v === null) {
    if (required) throw new ValidationError(`Campo obrigatório: ${field}`);
    return null;
  }
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new ValidationError(`Campo inválido: ${field}`);
  return v as number;
};

export async function upsertArtist(b: Record<string, unknown>) {
  const name = text(b.name, 120, 'name')!;
  const bio = text(b.bio, 4000, 'bio', false);
  const cc = text(b.countryCode, 2, 'countryCode', false)?.toUpperCase() ?? null;
  if (cc && !/^[A-Z]{2}$/.test(cc)) throw new ValidationError('countryCode deve ter 2 letras.');
  const r = await pool.query(
    `INSERT INTO artists (name, slug, bio, country_code) VALUES ($1,$2,$3,$4)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name,
       bio = COALESCE(EXCLUDED.bio, artists.bio), country_code = COALESCE(EXCLUDED.country_code, artists.country_code),
       updated_at = now()
     RETURNING id, slug, (xmax = 0) AS created`,
    [name, slugify(name), bio, cc],
  );
  return { id: r.rows[0].id as string, slug: r.rows[0].slug as string, created: r.rows[0].created as boolean };
}

const ALBUM_TYPES = ['album', 'ep', 'single', 'compilation', 'live', 'soundtrack', 'unknown'];

export async function upsertAlbum(artistSlug: string, b: Record<string, unknown>) {
  const title = text(b.title, 200, 'title')!;
  const type = text(b.albumType, 20, 'albumType', false) ?? 'unknown';
  if (!ALBUM_TYPES.includes(type)) throw new ValidationError('albumType inválido.');
  const date = text(b.releaseDate, 10, 'releaseDate', false);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ValidationError('releaseDate deve ser AAAA-MM-DD.');
  const a = await pool.query('SELECT id FROM artists WHERE slug=$1', [artistSlug]);
  if (!a.rowCount) throw new NotFoundError('Artista não encontrado.');
  const r = await pool.query(
    `INSERT INTO albums (artist_id, title, slug, album_type, release_date) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (artist_id, slug) DO UPDATE SET title = EXCLUDED.title,
       album_type = CASE WHEN EXCLUDED.album_type = 'unknown' THEN albums.album_type ELSE EXCLUDED.album_type END,
       release_date = COALESCE(EXCLUDED.release_date, albums.release_date), updated_at = now()
     RETURNING id, slug, (xmax = 0) AS created`,
    [a.rows[0].id, title, slugify(title), type, date],
  );
  return { id: r.rows[0].id as string, slug: r.rows[0].slug as string, created: r.rows[0].created as boolean };
}

/**
 * Música dentro de um álbum (cria a música e a posição na faixa). Chave natural: source (se dada) ou slug do título.
 * trackNumber opcional: sem ele, música nova entra no fim do álbum e música já presente mantém a posição.
 */
export async function upsertTrack(artistSlug: string, albumSlug: string, b: Record<string, unknown>) {
  const title = text(b.title, 200, 'title')!;
  const dur = int(b.durationSeconds, 1, 36000, 'durationSeconds');
  const trackNumber = int(b.trackNumber, 1, 9999, 'trackNumber');
  const discNumber = int(b.discNumber, 1, 99, 'discNumber') ?? 1;
  const src = (b.source ?? null) as { name?: unknown; id?: unknown } | null;
  const srcName = src ? text(src.name, 40, 'source.name') : null;
  const srcId = src ? text(String(src.id ?? ''), 80, 'source.id') : null;

  const al = await pool.query(
    `SELECT al.id album_id, ar.id artist_id FROM albums al JOIN artists ar ON ar.id = al.artist_id
      WHERE ar.slug = $1 AND al.slug = $2`, [artistSlug, albumSlug]);
  if (!al.rowCount) throw new NotFoundError('Álbum não encontrado.');
  const { album_id: albumId, artist_id: artistId } = al.rows[0] as { album_id: string; artist_id: string };

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // Serializa por artista: evita corrida em slug de música e em "próxima posição" quando o cliente envia em paralelo.
    await c.query('SELECT 1 FROM artists WHERE id = $1 FOR UPDATE', [artistId]);
    let slug = slugify(title);
    let songId: string | undefined;
    if (srcName) {
      songId = (await c.query('SELECT id FROM songs WHERE source_name=$1 AND source_id=$2', [srcName, srcId])).rows[0]?.id;
    }
    if (!songId) {
      const clash = await c.query('SELECT id, source_name, source_id FROM songs WHERE primary_artist_id=$1 AND slug=$2', [artistId, slug]);
      if (clash.rowCount) {
        const row = clash.rows[0];
        if (!srcName || (row.source_name === srcName && row.source_id === srcId)) songId = row.id;
        else slug += `-${slugify(srcId!)}`; // outra gravação com o mesmo título
      }
    }
    if (songId) {
      await c.query('UPDATE songs SET title=$2, duration_seconds=COALESCE($3, duration_seconds), updated_at=now() WHERE id=$1', [songId, title, dur]);
    } else {
      songId = (await c.query(
        `INSERT INTO songs (title, slug, primary_artist_id, duration_seconds, source_name, source_id)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [title, slug, artistId, dur, srcName, srcId])).rows[0].id as string;
    }
    const sg = (await c.query('SELECT slug FROM songs WHERE id=$1', [songId])).rows[0].slug as string;
    if (trackNumber !== null) {
      await c.query(
        `INSERT INTO album_tracks (album_id, song_id, disc_number, track_number) VALUES ($1,$2,$3,$4)
         ON CONFLICT (album_id, song_id) DO UPDATE SET disc_number=EXCLUDED.disc_number, track_number=EXCLUDED.track_number`,
        [albumId, songId, discNumber, trackNumber]);
    } else {
      await c.query(
        `INSERT INTO album_tracks (album_id, song_id, disc_number, track_number)
         SELECT $1, $2, $3, COALESCE(MAX(track_number), 0) + 1 FROM album_tracks WHERE album_id = $1 AND disc_number = $3
         ON CONFLICT (album_id, song_id) DO NOTHING`,
        [albumId, songId, discNumber]);
    }
    await c.query('COMMIT');
    return { id: songId, slug: sg };
  } catch (e) {
    await c.query('ROLLBACK');
    if ((e as { code?: string }).code === '23505') throw new ValidationError('Conflito de posição (disco/faixa) no álbum.');
    throw e;
  } finally { c.release(); }
}

export const LYRICS_MAX_CHARS = 100_000;

/** Grava a letra no Spaces (content-addressed, gzip) e registra a referência. Versão 1 por música; reenvio atualiza. */
export async function upsertLyrics(songId: string, b: Record<string, unknown>) {
  const plain = text(b.plain, LYRICS_MAX_CHARS, 'plain', false);
  const synced = text(b.synced, LYRICS_MAX_CHARS, 'synced', false);
  if (!plain && !synced) throw new ValidationError('Informe plain e/ou synced.');
  const lang = text(b.languageCode, 10, 'languageCode', false);
  const sName = text(b.sourceName, 40, 'sourceName', false);
  const sId = text(b.sourceId, 80, 'sourceId', false);
  const s = await pool.query('SELECT 1 FROM songs WHERE id=$1', [songId]);
  if (!s.rowCount) throw new NotFoundError('Música não encontrada.');

  const payload = Buffer.from(JSON.stringify({ schemaVersion: 1, plain, synced }), 'utf8');
  const sha = createHash('sha256').update(payload).digest('hex');
  const key = `${NOTARA_PREFIX}lyrics/v1/${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}.json.gz`;
  const body = gzipSync(payload);
  await putObject(key, body, { contentType: 'application/json', contentEncoding: 'gzip', metadata: { schema: '1', sha256: sha }, prefix: NOTARA_PREFIX });
  const r = await pool.query(
    `INSERT INTO lyrics (song_id, version_number, language_code, source_name, source_id, has_plain, has_synced,
                         content_key, content_url, content_sha256, content_size, rights_status, editorial_status)
     VALUES ($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'unknown','draft')
     ON CONFLICT (song_id, version_number) DO UPDATE SET
       language_code = COALESCE(EXCLUDED.language_code, lyrics.language_code),
       has_plain = EXCLUDED.has_plain, has_synced = EXCLUDED.has_synced,
       content_key = EXCLUDED.content_key, content_url = EXCLUDED.content_url,
       content_sha256 = EXCLUDED.content_sha256, content_size = EXCLUDED.content_size, updated_at = now()
     RETURNING id, (xmax = 0) AS created`,
    [songId, lang, sName, sId, !!plain, !!synced, key, objectUrl(key), sha, body.length]);
  return { id: r.rows[0].id as string, created: r.rows[0].created as boolean, sha256: sha, rightsStatus: 'unknown', editorialStatus: 'draft' };
}
