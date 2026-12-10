import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { pool } from '../db/pool.ts';
import { getObjectBuffer } from '../storage/spaces.ts';
import { slugify } from '../slug.ts';

// Conteúdo do objeto no Spaces: {schemaVersion:1, plain, synced} (JSON gzip).
export interface LyricsContent { plain: string | null; synced: string | null }

export interface SongLyrics {
  songId: string;
  songTitle: string;
  artistName: string;
  artistSlug: string;
  sourceName: string | null;
  content: LyricsContent;
}

const SHOW_DRAFT = () => process.env.SHOW_DRAFT === 'true';

// Cache pequeno por content_key (objeto imutável: content-addressed, então é seguro cachear).
const CACHE_MAX = 300;
const CACHE_TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; content: LyricsContent }>();

async function fetchContent(key: string, sha256: string | null): Promise<LyricsContent> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.content;

  const payload = gunzipSync(await getObjectBuffer(key));
  if (sha256 && createHash('sha256').update(payload).digest('hex') !== sha256) {
    throw new Error(`Integridade falhou para ${key}`);
  }
  const parsed = JSON.parse(payload.toString('utf8')) as { schemaVersion: number } & LyricsContent;
  if (parsed.schemaVersion !== 1) throw new Error(`schemaVersion não suportada em ${key}`);
  const content: LyricsContent = { plain: parsed.plain ?? null, synced: parsed.synced ?? null };

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), content });
  return content;
}

/** Letra mais recente de uma música, respeitando o gate de rascunho (SHOW_DRAFT). */
export async function getSongLyrics(songId: string): Promise<SongLyrics | null> {
  const r = await pool.query(
    `SELECT s.id, s.title, ar.name artist_name, ar.slug artist_slug, l.content_key, l.content_sha256, l.source_name
       FROM songs s
       JOIN artists ar ON ar.id = s.primary_artist_id
       JOIN lyrics l ON l.song_id = s.id
      WHERE s.id = $1 ${SHOW_DRAFT() ? '' : "AND l.editorial_status = 'published'"}
      ORDER BY l.version_number DESC
      LIMIT 1`,
    [songId],
  );
  const row = r.rows[0];
  if (!row) return null;
  const content = await fetchContent(row.content_key, row.content_sha256);
  return {
    songId: row.id,
    songTitle: row.title,
    artistName: row.artist_name,
    artistSlug: row.artist_slug,
    sourceName: row.source_name ?? null,
    content,
  };
}

/** Texto corrido: usa a versão simples; se não houver, remove os tempos do LRC. */
export function plainTextOf(c: LyricsContent): string | null {
  if (c.plain) return c.plain.trim();
  if (c.synced) return c.synced.replace(/^\[[^\]]*\]\s?/gm, '').trim();
  return null;
}

/** Formato LRC (sincronizado). Null quando a origem só tem texto simples. */
export function lrcTextOf(c: LyricsContent): string | null {
  return c.synced ? c.synced.trim() : null;
}

/**
 * LRC para LER na página: sem as linhas só com tempo ("[01:33.67]"). No padrão LRC essas linhas marcam o fim
 * da linha anterior (trecho instrumental), então continuam no .lrc baixado e na API (karaokê do SONORA usa);
 * na leitura elas só aparecem como linha vazia com número.
 */
export function lrcDisplayOf(c: LyricsContent): string | null {
  const lrc = lrcTextOf(c);
  if (!lrc) return null;
  return lrc.split(/\r?\n/).filter((l) => !/^(\s*\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+\s*$/.test(l)).join('\n');
}

export function downloadName(artistName: string, songTitle: string, ext: 'txt' | 'lrc'): string {
  return `${slugify(artistName)}-${slugify(songTitle)}.${ext}`;
}
