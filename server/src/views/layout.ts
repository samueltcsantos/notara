export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function page(title: string, body: string, q = ''): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Notara</title><link rel="stylesheet" href="/style.css"></head><body>
<header><a class="logo" href="/">Notara</a>
<form action="/busca" role="search"><input name="q" value="${esc(q)}" placeholder="Artista, álbum ou música" aria-label="Buscar" type="search"></form></header>
<main>${body}</main><footer>Notara · primeira versão</footer></body></html>`;
}
export const fmtDur = (s: number | null): string => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
