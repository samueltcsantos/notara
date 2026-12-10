import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pool } from '../db/pool.ts';
import { slugify } from '../slug.ts';
import { putObject, objectUrl, NOTARA_PREFIX } from '../storage/spaces.ts';
import { ConflictError, ValidationError } from './artists.ts';
import { cleanAlbumTitle, cleanSongTitle, gluedNumberStem, songTitleKey } from './titles.ts';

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
  const rawTitle = text(b.title, 200, 'title')!;
  const type = text(b.albumType, 20, 'albumType', false) ?? 'unknown';
  if (!ALBUM_TYPES.includes(type)) throw new ValidationError('albumType inválido.');
  const date = text(b.releaseDate, 10, 'releaseDate', false);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ValidationError('releaseDate deve ser AAAA-MM-DD.');
  const a = await pool.query('SELECT id, name FROM artists WHERE slug=$1', [artistSlug]);
  if (!a.rowCount) throw new NotFoundError('Artista não encontrado.');
  const title = cleanAlbumTitle(rawTitle, a.rows[0].name as string);   // "Legião Urbana_Que país é este" -> "Que país é este"
  // Álbum que já existe mantém o título (pode ter sido corrigido no admin ou pela limpeza do catálogo).
  const r = await pool.query(
    `INSERT INTO albums (artist_id, title, slug, album_type, release_date) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (artist_id, slug) DO UPDATE SET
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
  const rawTitle = text(b.title, 200, 'title')!;
  const dur = int(b.durationSeconds, 1, 36000, 'durationSeconds');
  const trackNumber = int(b.trackNumber, 1, 9999, 'trackNumber');
  const discNumber = int(b.discNumber, 1, 99, 'discNumber') ?? 1;
  const src = (b.source ?? null) as { name?: unknown; id?: unknown } | null;
  const srcName = src ? text(src.name, 40, 'source.name') : null;
  const srcId = src ? text(String(src.id ?? ''), 80, 'source.id') : null;

  const al = await pool.query(
    `SELECT al.id album_id, ar.id artist_id, ar.name artist_name FROM albums al JOIN artists ar ON ar.id = al.artist_id
      WHERE ar.slug = $1 AND al.slug = $2`, [artistSlug, albumSlug]);
  if (!al.rowCount) throw new NotFoundError('Álbum não encontrado.');
  const { album_id: albumId, artist_id: artistId, artist_name: artistName } = al.rows[0] as { album_id: string; artist_id: string; artist_name: string };
  // Título sem lixo de arquivo ("Dream On.mp3", "(Official Video)") e chave de identidade dentro do artista.
  const title = cleanSongTitle(rawTitle, artistName);
  const titleKey = songTitleKey(title, artistName);
  const stem = gluedNumberStem(titleKey);
  let merged = false;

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
      // Mesma chave = mesma música (outra gravação/versão do LRCLIB): não cria duplicata ("Eu Sei10" -> "Eu Sei").
      const same = await c.query(
        `SELECT id FROM songs WHERE primary_artist_id = $1 AND title_key = ANY($2::text[]) ORDER BY title_key = $3 DESC, created_at LIMIT 1`,
        [artistId, stem ? [titleKey, stem] : [titleKey], titleKey]);
      if (same.rowCount) { songId = same.rows[0].id as string; merged = true; }
    }
    if (!songId) {
      const clash = await c.query('SELECT id, source_name, source_id FROM songs WHERE primary_artist_id=$1 AND slug=$2', [artistId, slug]);
      if (clash.rowCount) {
        const row = clash.rows[0];
        if (!srcName || (row.source_name === srcName && row.source_id === srcId)) songId = row.id;
        else slug += `-${slugify(srcId!)}`; // outra gravação com o mesmo título
      }
    }
    if (merged) {
      // Versão duplicada: a música existente fica como está (título e fonte); só completa a duração se faltar.
      await c.query('UPDATE songs SET duration_seconds=COALESCE(duration_seconds, $2) WHERE id=$1', [songId, dur]);
    } else if (songId) {
      await c.query('UPDATE songs SET title=$2, title_key=$4, duration_seconds=COALESCE($3, duration_seconds), updated_at=now() WHERE id=$1',
        [songId, title, dur, titleKey]);
    } else {
      songId = (await c.query(
        `INSERT INTO songs (title, slug, primary_artist_id, duration_seconds, source_name, source_id, title_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [title, slug, artistId, dur, srcName, srcId, titleKey])).rows[0].id as string;
    }
    const sg = (await c.query('SELECT slug FROM songs WHERE id=$1', [songId])).rows[0].slug as string;
    if (merged) {
      // nada: a música já está no álbum dela; a versão duplicada não vira faixa extra em outro álbum
    } else if (trackNumber !== null) {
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
    return { id: songId, slug: sg, merged };
  } catch (e) {
    await c.query('ROLLBACK');
    if ((e as { code?: string }).code === '23505') throw new ValidationError('Conflito de posição (disco/faixa) no álbum.');
    throw e;
  } finally { c.release(); }
}

/** Música pela fonte da importação, com a fonte da letra atual (para a troca com expectSourceId). */
export async function findSongBySource(name: string, id: string) {
  const n = text(name, 40, 'name')!, i = text(id, 80, 'id')!;
  const r = await pool.query(
    `SELECT s.id, s.slug, s.title, s.duration_seconds, l.source_id lyrics_source_id, l.has_plain, l.has_synced
       FROM songs s LEFT JOIN lyrics l ON l.song_id = s.id AND l.version_number = 1
      WHERE s.source_name = $1 AND s.source_id = $2`, [n, i]);
  const x = r.rows[0];
  return x ? { id: x.id as string, slug: x.slug as string, title: x.title as string, durationSeconds: x.duration_seconds as number | null,
    lyricsSourceId: x.lyrics_source_id as string | null, hasPlain: !!x.has_plain, hasSynced: !!x.has_synced } : null;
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
  // Troca explícita (letra por consenso, F1.7): replace=true + expectSourceId = fonte da letra que está lá agora.
  // Se a letra já mudou desde a análise, recusa (409) em vez de sobrescrever às cegas.
  const replace = b.replace === true;
  const expect = replace ? text(b.expectSourceId, 80, 'expectSourceId') : null;
  const dur = replace ? int(b.durationSeconds, 1, 36000, 'durationSeconds') : null;
  if (replace && (!sId || !synced && !plain)) throw new ValidationError('replace exige sourceId e letra.');
  const s = await pool.query('SELECT 1 FROM songs WHERE id=$1', [songId]);
  if (!s.rowCount) throw new NotFoundError('Música não encontrada.');
  const cur = (await pool.query('SELECT id, source_id, has_plain, has_synced FROM lyrics WHERE song_id=$1 AND version_number=1', [songId])).rows[0] as
    { id: string; source_id: string | null; has_plain: boolean; has_synced: boolean } | undefined;
  const rank = (p: boolean, sy: boolean) => (sy ? 2 : 0) + (p ? 1 : 0);
  if (replace) {
    if (!cur || cur.source_id !== expect) throw new ConflictError('A letra mudou desde a análise (expectSourceId não confere).');
    if (cur.has_synced && !synced) throw new ValidationError('A troca não pode perder a letra sincronizada.');
  } else if (cur && sId && cur.source_id && cur.source_id !== sId && rank(!!plain, !!synced) <= rank(cur.has_plain, cur.has_synced)) {
    // Letra de OUTRA fonte (duplicata juntada pela chave do título) não substitui uma letra igual ou melhor.
    return { id: cur.id, created: false, kept: true, rightsStatus: 'unknown', editorialStatus: 'draft' };
  }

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
       source_name = COALESCE(EXCLUDED.source_name, lyrics.source_name), source_id = COALESCE(EXCLUDED.source_id, lyrics.source_id),
       content_key = EXCLUDED.content_key, content_url = EXCLUDED.content_url,
       content_sha256 = EXCLUDED.content_sha256, content_size = EXCLUDED.content_size, updated_at = now()
     RETURNING id, (xmax = 0) AS created`,
    [songId, lang, sName, sId, !!plain, !!synced, key, objectUrl(key), sha, body.length]);
  // Outra gravação (tempos da LRC são dela): a duração da música passa a ser a dessa gravação.
  if (replace && dur) await pool.query('UPDATE songs SET duration_seconds=$2, updated_at=now() WHERE id=$1', [songId, dur]);
  return { id: r.rows[0].id as string, created: r.rows[0].created as boolean, sha256: sha, rightsStatus: 'unknown', editorialStatus: 'draft' };
}
