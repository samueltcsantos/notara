// Busca do site: um disco feito por dois ou mais artistas existe uma vez sob CADA artista no banco (álbum tem um
// só artista). Na lista de resultados ele aparece uma vez, com os artistas juntos (QA 2026-12-06, problema 1).

export interface AlbumHit { title: string; slug: string; artist: string; artist_slug: string }
export interface GroupedAlbumHit { title: string; slug: string; artists: { name: string; slug: string }[] }

const norm = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();
const COLLAB = /(?:^| )(?:juntos|juntas|together)(?: |$)|&/;

/**
 * Junta resultados com o mesmo slug de álbum quando o título indica colaboração: cita um dos artistas
 * (palavra de 4+ letras do nome, ex. "Caetano E Chico Juntos") ou tem "juntos"/"together"/"&".
 * Títulos genéricos iguais de artistas diferentes ("Greatest Hits", "Ao Vivo") continuam separados.
 */
export function groupSharedAlbums(hits: AlbumHit[]): GroupedAlbumHit[] {
  const out: GroupedAlbumHit[] = [];
  const bySlug = new Map<string, AlbumHit[]>();
  for (const h of hits) bySlug.set(h.slug, [...(bySlug.get(h.slug) ?? []), h]);
  const done = new Set<string>();
  for (const h of hits) {
    if (done.has(h.slug)) continue;
    const same = bySlug.get(h.slug)!;
    const title = ` ${norm(h.title)} `;
    const names = same.flatMap((s) => norm(s.artist).split(' ').filter((w) => w.length >= 4));
    const collab = same.length > 1 && (COLLAB.test(title) || names.some((w) => title.includes(` ${w} `)));
    if (collab) {
      done.add(h.slug);
      out.push({ title: h.title, slug: h.slug, artists: same.map((s) => ({ name: s.artist, slug: s.artist_slug })) });
    } else {
      out.push({ title: h.title, slug: h.slug, artists: [{ name: h.artist, slug: h.artist_slug }] });
    }
  }
  return out;
}
