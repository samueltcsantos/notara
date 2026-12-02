export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const fmtDur = (s: number | null | undefined): string =>
  s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';

export const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/** Destino ativo da navegação (topo no desktop, barra inferior no celular). */
export type NavKey = 'inicio' | 'artistas' | 'busca' | 'conta' | 'admin' | null;

const ICON = {
  inicio: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  artistas: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a4 4 0 0 1 0 8"/><path d="M19 15c2 1 3 3 3 6"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  conta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
};
const svg = (paths: string) =>
  `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

function navLink(href: string, key: Exclude<NavKey, null>, label: string, active: NavKey, icon: string): string {
  const cur = key === active ? ' aria-current="page"' : '';
  return `<a href="${href}"${cur}>${svg(icon)}<span>${label}</span></a>`;
}

/**
 * Layout base. Marcadores preenchidos pelo servidor conforme a sessão:
 *   <!--NAV-->            ações do topo (Entrar / Admin / Sair)
 *   <!--ACCT:key-->       item "Conta"/"Entrar" das navegações
 *   <!--ADMINONLY-->…<!--/ADMINONLY-->  trecho visível só para administradores
 */
export function page(title: string, body: string, opts: { q?: string; description?: string; active?: NavKey } = {}): string {
  const desc = opts.description ? `<meta name="description" content="${esc(opts.description)}">` : '';
  const active = opts.active ?? null;
  const main = (cls: string) => `<nav class="${cls}" aria-label="Navegação principal">
    ${navLink('/', 'inicio', 'Início', active, ICON.inicio)}
    ${navLink('/artistas', 'artistas', 'Artistas', active, ICON.artistas)}
    ${navLink('/busca', 'busca', 'Buscar', active, ICON.busca)}
    <!--ACCT:${active ?? ''}-->
  </nav>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · Notara</title>${desc}
<meta name="theme-color" content="#121212">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=3">
<script src="/theme-init.js"></script>
</head><body>
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="topbar">
  <a class="logo" href="/" aria-label="Notara, início">Notara</a>
  ${main('top-nav')}
  <form class="search" action="/busca" role="search">
    <label class="sr-only" for="q">Buscar</label>
    <input id="q" name="q" value="${esc(opts.q ?? '')}" placeholder="Artista, álbum ou música" type="search" autocomplete="off" enterkeyhint="search">
  </form>
  <div class="top-actions">
    <button type="button" class="icon-btn" data-theme-toggle aria-label="Alternar tema claro e escuro">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>
    </button>
    <!--NAV-->
  </div>
</header>
<main id="conteudo" class="container">${body}</main>
<footer class="footer">Notara · catálogo em construção · ${process.env.SHOW_DRAFT === 'true'
    ? 'letras enviadas pela comunidade (LRCLIB); para pedir remoção, entre em contato'
    : 'letras sem licença confirmada não são publicadas'} · ${new Date().getFullYear()}</footer>
${main('bottom-nav')}
<script src="/app.js?v=3" defer></script>
</body></html>`;
}

export function notFound(what = 'Página'): string {
  return page('Não encontrado', `<section class="empty-state"><h1>${esc(what)} não encontrada</h1><p>O endereço pode ter mudado.</p><p><a class="btn" href="/">Voltar ao início</a></p></section>`);
}

export interface NavUser { name: string; isAdmin: boolean }

/** Ações do topo (Admin/Sair ou Entrar/Criar conta). */
export function navHtml(user: NavUser | null | undefined): string {
  if (!user) return '<a class="pill pill-ghost hide-mobile" href="/cadastrar">Criar conta</a><a class="pill hide-mobile" href="/entrar">Entrar</a>';
  const admin = user.isAdmin ? '<a class="pill hide-mobile" href="/admin">Admin</a>' : '';
  return `${admin}<form class="logout hide-mobile" action="/sair" method="post"><button type="submit" class="pill">Sair</button></form>`;
}

/** Item "Conta" (logado) ou "Entrar" (visitante) das navegações. */
export function accountLink(user: NavUser | null | undefined, active: string): string {
  const cur = active === 'conta' || active === 'admin' ? ' aria-current="page"' : '';
  return user
    ? `<a href="/conta"${cur}>${svg(ICON.conta)}<span>Conta</span></a>`
    : `<a href="/entrar"${cur}>${svg(ICON.conta)}<span>Entrar</span></a>`;
}

/** Preenche os marcadores do layout conforme a sessão. */
export function fillNav(html: string, user: NavUser | null | undefined): string {
  return html
    .replace('<!--NAV-->', navHtml(user))
    .replace(/<!--ACCT:([a-z]*)-->/g, (_m, a: string) => accountLink(user, a))
    .replace(/<!--ADMINONLY-->([\s\S]*?)<!--\/ADMINONLY-->/g, (_m, inner: string) => (user?.isAdmin ? inner : ''));
}

export function flashHtml(flash?: { type: 'ok' | 'erro'; text: string }): string {
  return flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';
}

/** Foto do artista (proxy) com versão no query string, ou iniciais. */
export function artistAvatar(a: { name: string; slug: string; photo_v?: string | null; has_photo?: boolean }, cls: string, size: number): string {
  if (a.has_photo) {
    const v = a.photo_v ? `?v=${esc(a.photo_v)}` : '';
    return `<img class="${cls}" src="/media/artistas/${esc(a.slug)}/foto${v}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
  }
  return `<span class="${cls} avatar-fallback" aria-hidden="true">${esc(initials(a.name))}</span>`;
}
