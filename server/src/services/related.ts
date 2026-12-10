import { pool } from '../db/pool.ts';

export const RELATED_LIMIT = 10;

/**
 * "Mais do artista" na página da música: a 1ª faixa com letra de cada um dos outros álbuns do artista,
 * na ordem da página do artista (mais faixas primeiro, depois título). O dump não tem popularidade,
 * mas a ordem das faixas veio dela (CLAUDE.md §11), então a faixa 1 é a mais procurada do álbum.
 * Exclui o álbum da música (já listado em "Mais de {álbum}") e as músicas passadas em `exclude`.
 */
export async function getArtistHighlights(
  artistId: string, albumId: string | null, exclude: string[], limit = RELATED_LIMIT,
): Promise<{ id: string; title: string; slug: string }[]> {
  const r = await pool.query(
    `SELECT id, title, slug FROM (
       SELECT DISTINCT ON (al.id) al.id album_id, c.n, al.title album_title, s.id, s.title, s.slug
         FROM albums al
         JOIN LATERAL (SELECT count(*) n FROM album_tracks t WHERE t.album_id = al.id) c ON c.n > 0
         JOIN album_tracks at ON at.album_id = al.id
         JOIN songs s ON s.id = at.song_id
        WHERE al.artist_id = $1
          AND ($2::uuid IS NULL OR al.id <> $2::uuid)
          AND s.id <> ALL($3::uuid[])
          AND EXISTS (SELECT 1 FROM lyrics l WHERE l.song_id = s.id)
        ORDER BY al.id, at.disc_number, at.track_number) x
      ORDER BY n DESC, lower(immutable_unaccent(album_title)), album_id
      LIMIT $4`,
    [artistId, albumId, exclude, limit * 3],
  );
  // A mesma música pode abrir mais de um álbum (coletâneas): mostra uma vez só.
  const seen = new Set<string>();
  return r.rows.filter((row) => !seen.has(row.id) && seen.add(row.id)).slice(0, limit);
}
