import { pool } from '../db/pool.ts';

/** Resultados por seção na primeira tela e depois de "Mostrar mais". */
export const SEARCH_LIMIT = { artists: 8, albums: 12, songs: 30 };
export const SEARCH_LIMIT_ALL = { artists: 40, albums: 100, songs: 200 };
const MAX_TOKENS = 8;

export interface ArtistHit { name: string; slug: string; songs: number; has_photo: boolean; photo_v: string | null }
export interface AlbumHitRow { title: string; slug: string; artist: string; artist_slug: string }
export interface SongHit { title: string; slug: string; artist: string; artist_slug: string }
export interface SearchResult {
  artists: ArtistHit[]; albums: AlbumHitRow[]; songs: SongHit[];
  totals: { artists: number; albums: number; songs: number };
  /** Nomes parecidos, só quando nada foi encontrado. */
  suggestions: { artists: { name: string; slug: string }[]; songs: SongHit[] };
}

export const emptySearch = (): SearchResult => ({
  artists: [], albums: [], songs: [], totals: { artists: 0, albums: 0, songs: 0 }, suggestions: { artists: [], songs: [] },
});

/** Palavras da busca, sem pontuação e sem repetição. Acento quem tira é o banco (mesma função do índice). */
export function searchTokens(q: string): string[] {
  const words = q.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  return [...new Set(words)].slice(0, MAX_TOKENS);
}

const N = (c: string) => `immutable_unaccent(lower(${c}))`;
/** Texto só com palavras separadas por um espaço: "Rock'n'Roll!" -> "rock n roll". */
const WORDS = (c: string) => `btrim(regexp_replace(${N(c)}, '[^[:alnum:]]+', ' ', 'g'))`;

/**
 * Título casa quando toda palavra da busca está no título ou no nome do artista e ao menos uma está no título
 * ("legiao urbana tempo perdido"). Parâmetros: $1..$n = palavras; o último = limite.
 * Relevância: título igual à busca; título inteiro contido na busca; começa com a busca; contém a frase; o resto.
 */
function titleQuery(from: string, title: string, tokens: string[], extraOrder: string): string {
  const like = (col: string, i: number) => `${N(col)} LIKE '%' || immutable_unaccent($${i + 1}) || '%'`;
  const idx = tokens.map((_, i) => i);
  // Palavras de 1–2 letras não usam o índice de trigramas: só entram aqui se não houver outra.
  const strong = idx.filter((i) => tokens[i]!.length >= 3);
  const inTitle = (strong.length ? strong : idx).map((i) => like(title, i)).join(' OR ');
  const everywhere = idx.map((i) => `(${like(title, i)} OR ${like('ar.name', i)})`).join(' AND ');
  const arr = `ARRAY[${idx.map((i) => `immutable_unaccent($${i + 1})`).join(',')}]::text[]`;
  const phrase = `array_to_string(${arr}, ' ')`;
  return `
    SELECT title, slug, artist, artist_slug, count(*) OVER ()::int total FROM (
      SELECT ${title} title, x.slug, ar.name artist, ar.slug artist_slug, ${WORDS(title)} w, ${extraOrder} pop
        ${from} WHERE (${inTitle}) AND ${everywhere}) c
     ORDER BY CASE WHEN w = ${phrase} THEN 0
                   WHEN w <> '' AND string_to_array(w, ' ') <@ ${arr} THEN 1
                   WHEN w LIKE ${phrase} || ' %' THEN 2
                   WHEN ' ' || w || ' ' LIKE '% ' || ${phrase} || ' %' THEN 3
                   ELSE 4 END,
              length(w), pop DESC, title, artist
     LIMIT $${tokens.length + 1}`;
}

export async function searchCatalog(q: string, limit = SEARCH_LIMIT): Promise<SearchResult> {
  const out = emptySearch();
  const tokens = searchTokens(q);
  if (!tokens.length) return out;
  const idx = tokens.map((_, i) => i + 1);
  const arr = `ARRAY[${idx.map((i) => `immutable_unaccent($${i})`).join(',')}]::text[]`;

  const [artists, albums, songs] = await Promise.all([
    // Artista: tem todas as palavras, ou o nome inteiro está dentro da busca ("legiao urbana tempo perdido").
    pool.query(
      `SELECT ar.name, ar.slug, ar.image_key IS NOT NULL has_photo, left(ar.image_sha256, 10) photo_v,
              (SELECT count(*)::int FROM songs s WHERE s.primary_artist_id = ar.id) songs, count(*) OVER ()::int total
         FROM artists ar
        WHERE (${idx.map((i) => `${N('ar.name')} LIKE '%' || immutable_unaccent($${i}) || '%'`).join(' AND ')})
           OR (${WORDS('ar.name')} <> '' AND string_to_array(${WORDS('ar.name')}, ' ') <@ ${arr})
        ORDER BY (${WORDS('ar.name')} = array_to_string(${arr}, ' ')) DESC, 5 DESC, ar.name
        LIMIT $${tokens.length + 1}`, [...tokens, limit.artists]),
    pool.query(titleQuery('FROM albums x JOIN artists ar ON ar.id = x.artist_id', 'x.title', tokens,
      '(SELECT count(*) FROM album_tracks at WHERE at.album_id = x.id)'), [...tokens, limit.albums]),
    // Sem dado de popularidade: a música que aparece em mais álbuns vem antes entre títulos iguais.
    pool.query(titleQuery('FROM songs x JOIN artists ar ON ar.id = x.primary_artist_id', 'x.title', tokens,
      '(SELECT count(*) FROM album_tracks at WHERE at.song_id = x.id)'), [...tokens, limit.songs]),
  ]);
  const strip = <T>(rows: (T & { total?: number })[]): T[] => rows.map(({ total: _t, ...r }) => r as T);
  out.totals = { artists: artists.rows[0]?.total ?? 0, albums: albums.rows[0]?.total ?? 0, songs: songs.rows[0]?.total ?? 0 };
  out.artists = strip<ArtistHit>(artists.rows);
  out.albums = strip<AlbumHitRow>(albums.rows);
  out.songs = strip<SongHit>(songs.rows);

  if (!out.artists.length && !out.albums.length && !out.songs.length) {
    const phrase = tokens.join(' ');
    const [a, s] = await Promise.all([
      pool.query(`SELECT name, slug FROM artists WHERE ${N('name')} % immutable_unaccent($1)
                   ORDER BY similarity(${N('name')}, immutable_unaccent($1)) DESC LIMIT 4`, [phrase]),
      pool.query(`SELECT x.title, x.slug, ar.name artist, ar.slug artist_slug FROM songs x JOIN artists ar ON ar.id = x.primary_artist_id
                   WHERE ${N('x.title')} % immutable_unaccent($1)
                   ORDER BY similarity(${N('x.title')}, immutable_unaccent($1)) DESC LIMIT 6`, [phrase]),
    ]);
    out.suggestions = { artists: a.rows, songs: s.rows };
  }
  return out;
}
