export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const fmtDur = (s: number | null | undefined): string =>
  s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';

export const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

// Script de tema roda antes do primeiro paint (arquivo externo: CSP sem inline).
export function page(title: string, body: string, opts: { q?: string; description?: string; head?: string } = {}): string {
  const desc = (opts.description ? `<meta name="description" content="${esc(opts.description)}">` : '') + (opts.head ?? '');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Notara</title>${desc}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
<script src="/theme-init.js"></script>
</head><body>
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="topbar">
  <a class="logo" href="/" aria-label="Notara, início">Notara</a>
  <form class="search" action="/busca" role="search">
    <label class="sr-only" for="q">Buscar</label>
    <input id="q" name="q" value="${esc(opts.q ?? '')}" placeholder="Artista, álbum ou música" type="search" autocomplete="off">
  </form>
  <nav class="top-actions" aria-label="Preferências">
    <button type="button" class="icon-btn" data-theme-toggle aria-label="Alternar tema claro e escuro">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>
    </button>
    <!--NAV-->
  </nav>
</header>
<main id="conteudo" class="container">${body}</main>
<footer class="footer"><p>Notara · catálogo em construção · letras sem licença confirmada não são publicadas</p><nav aria-label="Institucional"><a href="/docs">Documentação da API</a> · <a href="/termos">Termos de Serviço</a> · <a href="/privacidade">Privacidade</a></nav></footer>
<script src="/app.js" defer></script>
</body></html>`;
}

export function notFound(what = 'Página'): string {
  return page('Não encontrado', `<section class="empty"><h1>${esc(what)} não encontrada</h1><p><a href="/">Voltar ao início</a></p></section>`);
}

export interface NavUser { name: string; email?: string; isAdmin: boolean }

/** Conteúdo do cabeçalho: Entrar/Criar conta, ou Desenvolvedor/Admin/Sair. Preenche <!--NAV--> no envio. */
export function navHtml(user: NavUser | null | undefined): string {
  if (!user) return '<a class="pill" href="/entrar">Entrar</a><a class="pill" href="/cadastrar">Criar conta</a>';
  const admin = user.isAdmin ? '<a class="pill" href="/admin">Admin</a>' : '';
  return `<a class="pill" href="/desenvolvedor">Desenvolvedor</a>${admin}<form class="logout" action="/sair" method="post"><button type="submit" class="pill">Sair</button></form>`;
}

/** Subnav da área do desenvolvedor (ou do admin). */
export function subnav(label: string, items: { href: string; text: string; current: boolean }[]): string {
  const links = items.map((i) => `<a href="${i.href}"${i.current ? ' aria-current="page"' : ''}>${esc(i.text)}</a>`).join('');
  return `<nav class="subnav" aria-label="${esc(label)}">${links}</nav>`;
}
