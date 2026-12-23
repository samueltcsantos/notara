import { createHash } from 'node:crypto';
import { pool } from '../db/pool.ts';
import { slugify } from '../slug.ts';
import { getObjectBuffer, putObject, NOTARA_PREFIX } from '../storage/spaces.ts';

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export interface NewArtist {
  name: string;
  bio?: string | null;
  countryCode?: string | null;
  photo?: { buffer: Buffer } | null;
}

/** Erros de validação: a mensagem é uma chave de tradução (i18n) ou um texto livre. */
export class ValidationError extends Error {}
export class ConflictError extends Error {}

/** Detecta o tipo real pelo conteúdo (magic bytes). Nunca confiar no nome/MIME enviado. */
export function sniffImage(buf: Buffer): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  return t ? t.slice(0, max) : null;
}

async function uploadPhoto(buffer: Buffer, folder: 'artists' | 'albums' = 'artists'): Promise<{ key: string; url: string; sha256: string; mime: string }> {
  const img = sniffImage(buffer);
  if (!img) throw new ValidationError('err.photoInvalid');
  if (buffer.length > PHOTO_MAX_BYTES) throw new ValidationError('err.photoTooBig');
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const key = `${NOTARA_PREFIX}${folder}/v1/${sha256}.${img.ext}`;
  const up = await putObject(key, buffer, { contentType: img.mime, metadata: { sha256 }, prefix: NOTARA_PREFIX });
  return { key, url: up.url, sha256, mime: img.mime };
}

export interface ArtistEdit {
  name: string;
  bio?: string | null;
  countryCode?: string | null;
  photo?: { buffer: Buffer } | null;
  removePhoto?: boolean;
}

/**
 * Edita um artista existente (admin). O slug NÃO muda ao renomear: os links públicos continuam valendo.
 * Foto nova substitui a anterior; removePhoto apaga a referência (o objeto no Spaces fica, é content-addressed).
 */
export async function updateArtist(slug: string, input: ArtistEdit): Promise<{ slug: string }> {
  const name = cleanText(input.name, 120);
  if (!name) throw new ValidationError('err.artistName');
  const bio = cleanText(input.bio ?? null, 4000);
  const country = cleanText(input.countryCode ?? null, 2)?.toUpperCase() ?? null;
  if (country && !/^[A-Z]{2}$/.test(country)) throw new ValidationError('err.country');
  const photo = input.photo ? await uploadPhoto(input.photo.buffer) : null;

  const sets = ['name = $2', 'bio = $3', 'country_code = $4', 'updated_at = now()'];
  const params: unknown[] = [slug, name, bio, country];
  if (photo) {
    params.push(photo.key, photo.url, photo.sha256, photo.mime);
    sets.push('image_key = $5', 'image_url = $6', 'image_sha256 = $7', 'image_mime = $8');
  } else if (input.removePhoto) {
    sets.push('image_key = NULL', 'image_url = NULL', 'image_sha256 = NULL', 'image_mime = NULL');
  }
  const r = await pool.query(`UPDATE artists SET ${sets.join(', ')} WHERE slug = $1 RETURNING slug`, params);
  if (!r.rowCount) throw new ValidationError('err.artistNotFound');
  return { slug };
}

/** Cadastra um artista (com foto e bibliografia opcionais). Sem colisão silenciosa de slug. */
export async function createArtist(input: NewArtist): Promise<{ id: string; slug: string }> {
  const name = cleanText(input.name, 120);
  if (!name) throw new ValidationError('err.artistName');
  const bio = cleanText(input.bio ?? null, 4000);
  const country = cleanText(input.countryCode ?? null, 2)?.toUpperCase() ?? null;
  if (country && !/^[A-Z]{2}$/.test(country)) throw new ValidationError('err.country');

  const slug = slugify(name);
  const exists = await pool.query('SELECT 1 FROM artists WHERE slug = $1', [slug]);
  if (exists.rowCount) throw new ConflictError('err.artistExists');

  const photo = input.photo ? await uploadPhoto(input.photo.buffer) : null;

  const r = await pool.query(
    `INSERT INTO artists (name, slug, bio, country_code, image_key, image_url, image_sha256, image_mime)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [name, slug, bio, country, photo?.key ?? null, photo?.url ?? null, photo?.sha256 ?? null, photo?.mime ?? null],
  );
  return { id: r.rows[0].id, slug };
}

export async function getArtistBySlug(slug: string) {
  return (await pool.query(
    `SELECT id, name, slug, bio, country_code, image_key, image_mime, image_sha256 FROM artists WHERE slug = $1`,
    [slug],
  )).rows[0] as
    | { id: string; name: string; slug: string; bio: string | null; country_code: string | null; image_key: string | null; image_mime: string | null; image_sha256: string | null }
    | undefined;
}

export interface ArtistListItem { name: string; slug: string; country_code: string | null; has_photo: boolean; photo_v: string | null; songs: number }

// Inicial para o índice A–Z: ignora artigo inicial ("The", "Os", "A"...) e acento; fora de A–Z vira "#".
// Mesma regra de firstLetter() em views/catalog.ts.
const LETTER_SQL = `(SELECT CASE WHEN x ~ '^[A-Z]' THEN left(x, 1) ELSE '#' END
  FROM (SELECT upper(immutable_unaccent(regexp_replace(btrim(ar.name), '^(the|os|as|o|a)\\s+', '', 'i'))) x) t)`;

// Ordem da lista: "#" primeiro, depois A–Z pela mesma regra da inicial ("The Beatles" fica no B).
const SORT_SQL = `(${LETTER_SQL} <> '#'), ${LETTER_SQL}, lower(immutable_unaccent(regexp_replace(btrim(ar.name), '^(the|os|as|o|a)\\s+', '', 'i'))), ar.id`;

export const ARTISTS_PER_PAGE = 100;

export interface LetterCount { l: string; n: number }

export interface ArtistPage {
  items: ArtistListItem[];
  total: number;
  page: number;
  pages: number;
  letters: LetterCount[]; // iniciais que têm artistas, com a quantidade (respeitando o filtro de país)
}

/** Lista paginada no banco: devolve só a página pedida (com contagem de músicas só dessas linhas). */
export async function listArtistsPage(opts: { letra: string | null; pais: 'BR' | 'INT' | null; page: number; perPage?: number }): Promise<ArtistPage> {
  const perPage = opts.perPage ?? ARTISTS_PER_PAGE;
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.pais === 'BR') where.push(`ar.country_code = 'BR'`);
  if (opts.pais === 'INT') where.push(`ar.country_code IS DISTINCT FROM 'BR'`);
  const baseWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  if (opts.letra) { params.push(opts.letra); where.push(`${LETTER_SQL} = $${params.length}`); }
  const fullWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [count, letters] = await Promise.all([
    pool.query(`SELECT count(*)::int n FROM artists ar ${fullWhere}`, params),
    pool.query(`SELECT ${LETTER_SQL} l, count(*)::int n FROM artists ar ${baseWhere} GROUP BY 1`),
  ]);
  const total: number = count.rows[0].n;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, Math.floor(opts.page) || 1), pages);

  const items = (await pool.query(
    `SELECT ar.name, ar.slug, ar.country_code, ar.image_key IS NOT NULL has_photo, left(ar.image_sha256, 10) photo_v,
            (SELECT count(*)::int FROM songs s WHERE s.primary_artist_id = ar.id) songs
       FROM artists ar ${fullWhere}
      ORDER BY ${SORT_SQL}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, perPage, (page - 1) * perPage],
  )).rows as ArtistListItem[];

  return { items, total, page, pages, letters: letters.rows as LetterCount[] };
}

export const ADMIN_ARTISTS_PER_PAGE = 10;

/** Lista do admin: filtro por nome (sem acento) e paginação no banco. */
export async function listArtistsAdmin(opts: { q: string; page: number; perPage?: number }) {
  const perPage = opts.perPage ?? ADMIN_ARTISTS_PER_PAGE;
  const q = opts.q.trim().toLowerCase();
  const params: unknown[] = [];
  let where = '';
  if (q) { params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`); where = `WHERE immutable_unaccent(lower(ar.name)) LIKE immutable_unaccent($1)`; }
  const [cnt, all] = await Promise.all([
    pool.query(`SELECT count(*)::int n FROM artists ar ${where}`, params),
    pool.query(`SELECT count(*)::int total, count(*) FILTER (WHERE image_key IS NULL)::int no_photo FROM artists`),
  ]);
  const total: number = cnt.rows[0].n;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, Math.floor(opts.page) || 1), pages);
  const items = (await pool.query(
    `SELECT ar.name, ar.slug, ar.country_code, ar.image_key IS NOT NULL has_photo, left(ar.image_sha256, 10) photo_v,
            (SELECT count(*)::int FROM songs s WHERE s.primary_artist_id = ar.id) songs
       FROM artists ar ${where}
      ORDER BY lower(immutable_unaccent(ar.name)), ar.id
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, perPage, (page - 1) * perPage],
  )).rows as ArtistListItem[];
  return { items, total, page, pages, totalAll: all.rows[0].total as number, noPhotoAll: all.rows[0].no_photo as number };
}
export type AdminArtistPage = Awaited<ReturnType<typeof listArtistsAdmin>>;

export async function listArtists() {
  return (await pool.query(
    `SELECT ar.name, ar.slug, ar.country_code, ar.image_key IS NOT NULL has_photo, left(ar.image_sha256, 10) photo_v,
            count(DISTINCT s.id)::int songs
       FROM artists ar LEFT JOIN songs s ON s.primary_artist_id = ar.id
      GROUP BY ar.id ORDER BY ar.name`,
  )).rows as ArtistListItem[];
}

export const ALBUMS_PER_PAGE = 10;
/** Faixas mostradas por álbum na página do artista; o resto fica na página do álbum. */
export const TRACKS_PREVIEW = 10;

export interface TrackRow { song_id: string; title: string; slug: string; duration_seconds: number | null; track_number: number; has_lyrics: boolean }
export interface AlbumRow {
  id: string; title: string; slug: string; type: string;
  cover_key: string | null; cover_sha256: string | null; track_count: number; tracks: TrackRow[];
}
export interface AlbumPage { albums: AlbumRow[]; totalAlbums: number; totalSongs: number; page: number; pages: number }

const ALBUM_COLS = `al.id, al.title, al.slug, al.album_type::text AS type, al.cover_key, al.cover_sha256`;

async function tracksOf(albumIds: string[], perAlbum: number | null): Promise<Map<string, TrackRow[]>> {
  const out = new Map<string, TrackRow[]>(albumIds.map((id) => [id, []]));
  if (!albumIds.length) return out;
  const r = await pool.query(
    `SELECT * FROM (
       SELECT at.album_id, s.id song_id, s.title, s.slug, s.duration_seconds, at.track_number,
              EXISTS (SELECT 1 FROM lyrics l WHERE l.song_id = s.id) has_lyrics,
              row_number() OVER (PARTITION BY at.album_id ORDER BY at.disc_number, at.track_number) rn
         FROM album_tracks at JOIN songs s ON s.id = at.song_id
        WHERE at.album_id = ANY($1::uuid[])) x
      WHERE $2::int IS NULL OR rn <= $2
      ORDER BY rn`,
    [albumIds, perAlbum],
  );
  for (const row of r.rows) out.get(row.album_id)?.push(row);
  return out;
}

/**
 * Discografia paginada: só os álbuns da página (mais faixas primeiro, depois título) e,
 * de cada um, as primeiras TRACKS_PREVIEW faixas. Artista com 1.000+ músicas continua leve.
 */
export async function getAlbumsPage(artistId: string, page: number, perPage = ALBUMS_PER_PAGE): Promise<AlbumPage> {
  const tot = (await pool.query(
    `SELECT (SELECT count(*)::int FROM albums al WHERE al.artist_id = $1
               AND EXISTS (SELECT 1 FROM album_tracks at WHERE at.album_id = al.id)) albums,
            (SELECT count(DISTINCT at.song_id)::int FROM album_tracks at JOIN albums al ON al.id = at.album_id
              WHERE al.artist_id = $1) songs`, [artistId])).rows[0];
  const pages = Math.max(1, Math.ceil(tot.albums / perPage));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = (await pool.query(
    `SELECT ${ALBUM_COLS}, c.n::int track_count
       FROM albums al JOIN LATERAL (SELECT count(*) n FROM album_tracks at WHERE at.album_id = al.id) c ON c.n > 0
      WHERE al.artist_id = $1
      ORDER BY c.n DESC, lower(immutable_unaccent(al.title)), al.id
      LIMIT $2 OFFSET $3`, [artistId, perPage, (p - 1) * perPage])).rows as Omit<AlbumRow, 'tracks'>[];
  const tracks = await tracksOf(rows.map((r) => r.id), TRACKS_PREVIEW);
  return { albums: rows.map((r) => ({ ...r, tracks: tracks.get(r.id)! })), totalAlbums: tot.albums, totalSongs: tot.songs, page: p, pages };
}

/** Um álbum com todas as faixas. */
export async function getAlbum(artistId: string, slug: string): Promise<AlbumRow | undefined> {
  const al = (await pool.query(
    `SELECT ${ALBUM_COLS}, (SELECT count(*)::int FROM album_tracks at WHERE at.album_id = al.id) track_count
       FROM albums al WHERE al.artist_id = $1 AND al.slug = $2`, [artistId, slug])).rows[0] as Omit<AlbumRow, 'tracks'> | undefined;
  if (!al) return undefined;
  return { ...al, tracks: (await tracksOf([al.id], null)).get(al.id)! };
}

export const ALBUM_TYPES = ['album', 'ep', 'single', 'compilation', 'live', 'soundtrack', 'unknown'] as const;

export interface AlbumEdit { title: string; type?: string | null; cover?: { buffer: Buffer } | null; removeCover?: boolean }

/** Edita um álbum (admin): título, tipo e capa. O slug NÃO muda (links continuam valendo). */
export async function updateAlbum(albumId: string, input: AlbumEdit): Promise<void> {
  const title = cleanText(input.title, 200);
  if (!title) throw new ValidationError('err.albumTitle');
  const type = input.type || 'unknown';
  if (!(ALBUM_TYPES as readonly string[]).includes(type)) throw new ValidationError('err.albumType');
  const cover = input.cover ? await uploadPhoto(input.cover.buffer, 'albums') : null;
  const sets = ['title = $2', 'album_type = $3::album_type', 'updated_at = now()'];
  const params: unknown[] = [albumId, title, type];
  if (cover) {
    params.push(cover.key, cover.url, cover.sha256, cover.mime);
    sets.push('cover_key = $4', 'cover_url = $5', 'cover_sha256 = $6', 'cover_mime = $7');
  } else if (input.removeCover) {
    sets.push('cover_key = NULL', 'cover_url = NULL', 'cover_sha256 = NULL', 'cover_mime = NULL');
  }
  const r = await pool.query(`UPDATE albums SET ${sets.join(', ')} WHERE id = $1`, params);
  if (!r.rowCount) throw new ValidationError('err.albumNotFound');
}

export async function getAlbumCover(albumId: string): Promise<{ key: string; mime: string } | undefined> {
  const r = (await pool.query('SELECT cover_key, cover_mime FROM albums WHERE id = $1', [albumId])).rows[0];
  return r?.cover_key && r.cover_mime ? { key: r.cover_key, mime: r.cover_mime } : undefined;
}

/** Bytes da foto (proxy: o bucket é privado). */
export async function getArtistPhoto(image_key: string): Promise<Buffer> {
  return getObjectBuffer(image_key);
}
