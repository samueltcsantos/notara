import { esc } from './layout.ts';

// Selo de disco: a identidade de cada artista quando não há foto (quase sempre). A cor sai do slug, então é
// sempre a mesma em todas as telas. Sem estilo inline (CSP): cor e tamanho do nome são classes do style.css.
const COLORS = 6;

export function seloColor(slug: string): number {
  let h = 0;
  for (const c of slug) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h % COLORS;
}

/** Tamanhos do nome (classes f1..f6), em % do diâmetro. Iguais aos do style.css. */
const SIZES = [17, 14, 11.5, 9.5, 8, 6.6];
const WIDTH = 68; // largura útil da faixa do nome, em % do diâmetro
const CHAR = 0.54; // largura média da letra estreita, em em

const units = (w: string): number => [...w].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 2 : 1), 0);

/** Maior tamanho em que o nome cabe quebrando só entre palavras. */
export function seloSize(name: string, height = 28): number {
  const words = name.split(/\s+/).filter(Boolean).map(units);
  for (let i = 0; i < SIZES.length; i++) {
    const size = SIZES[i]!;
    const max = WIDTH / (size * CHAR);
    if (words.some((w) => w > max)) continue;
    let lines = 1, used = 0;
    for (const w of words) {
      if (used && used + 1 + w > max) { lines++; used = w; } else used += (used ? 1 : 0) + w;
    }
    if (lines * size * 1.02 <= height) return i + 1;
  }
  return SIZES.length;
}

export interface SeloOf { name: string; slug: string; has_photo?: boolean; photo_v?: string | null }

/** Selo grande: nome em cima, furo no centro, informação embaixo. Com foto, ela ocupa a metade de cima. */
export function selo(a: SeloOf, info: string, eager = false): string {
  const cls = `selo s${seloColor(a.slug)}`;
  if (a.has_photo) {
    const v = a.photo_v ? `?v=${esc(a.photo_v)}` : '';
    return `<span class="${cls} has-photo f${seloSize(a.name, 20)}"><img src="/media/artistas/${esc(a.slug)}/foto${v}" alt="" width="220" height="220" ${eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async"><span class="selo-name">${esc(a.name)}</span> <span class="selo-info">${esc(info)}</span></span>`;
  }
  return `<span class="${cls} f${seloSize(a.name)}"><span class="selo-name">${esc(a.name)}</span> <span class="selo-hole"></span><span class="selo-info">${esc(info)}</span></span>`;
}

/** Disco pequeno, só a cor do artista. Decorativo: o nome está sempre ao lado. */
export function seloMini(artistSlug: string, cls = ''): string {
  return `<span class="selo-mini s${seloColor(artistSlug)}${cls ? ` ${cls}` : ''}" aria-hidden="true"></span>`;
}
