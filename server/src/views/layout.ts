import { t, tn, htmlLang, jsMessages, currentLocale, LOCALES, LOCALE_NAMES, type Key } from '../i18n/index.ts';
import { CONTACT_EMAIL } from '../config/billing.ts';

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const fmtDur = (s: number | null | undefined): string =>
  s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';

export const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** Contagem traduzida com plural ("1 música" / "20 músicas"). */
export const count = (key: Key, n: number): string => tn(key, n);

/** Destino ativo da navegação (topo no desktop, barra inferior no celular). */
export type NavKey = 'inicio' | 'artistas' | 'busca' | 'conta' | 'admin' | null;

const ICON = {
  inicio: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  artistas: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a4 4 0 0 1 0 8"/><path d="M19 15c2 1 3 3 3 6"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  conta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
};
const GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/>';
const svg = (paths: string) =>
  `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

function navLink(href: string, key: Exclude<NavKey, null>, label: string, active: NavKey, icon: string): string {
  const cur = key === active ? ' aria-current="page"' : '';
  return `<a href="${href}"${cur}>${svg(icon)}<span>${label}</span></a>`;
}

/**
 * Layout base. Marcadores preenchidos pelo servidor conforme a sessão:
 *   <!--NAV:key-->        ações do topo (Entrar, ou Conta / Admin / Sair)
 *   <!--ACCT:key-->       item "Conta"/"Entrar" das navegações
 *   <!--ADMINONLY-->…<!--/ADMINONLY-->  trecho visível só para administradores
 */
// Versão dos arquivos estáticos = hash do conteúdo, calculado no boot: mudou o CSS/JS, muda a URL (sem cache velho)
// e ninguém precisa lembrar de subir um ?v= à mão.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const assetVersion = (file: string): string => {
  try { return createHash('sha256').update(readFileSync(join(import.meta.dirname, '..', '..', 'public', file))).digest('hex').slice(0, 10); }
  catch { return String(Date.now()); }
};
const CSS_V = assetVersion('style.css');
const JS_V = assetVersion('app.js');

export function page(title: string, body: string, opts: { q?: string; description?: string; active?: NavKey; head?: string; band?: string; noSearch?: boolean } = {}): string {
  const desc = (opts.description ? `<meta name="description" content="${esc(opts.description)}">` : '') + (opts.head ?? '');
  const active = opts.active ?? null;
  const home = navLink('/', 'inicio', esc(t('nav.home')), active, ICON.inicio);
  const artists = navLink('/artistas', 'artistas', esc(t('nav.artists')), active, ICON.artistas);
  // Topo: a busca é o próprio campo e a conta fica à direita. Barra inferior (celular): os quatro destinos.
  const search = navLink('/busca', 'busca', esc(t('nav.search')), active, ICON.busca);
  return `<!doctype html><html lang="${htmlLang()}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · Notara</title>${desc}
<meta name="theme-color" content="#1238a8">
<link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml">
<link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=${CSS_V}">
<script src="/theme-init.js"></script>
</head><body data-i18n="${esc(JSON.stringify(jsMessages()))}">
<a class="skip" href="#conteudo">${esc(t('nav.skip'))}</a>
<header class="topbar">
  <a class="logo" href="/" aria-label="${esc(t('nav.logo'))}">Notara</a>
  <nav class="top-nav" aria-label="${esc(t('nav.main'))}">${home}${artists}</nav>
  ${opts.noSearch ? '<span class="search"></span>' : `<form class="search" action="/busca" role="search">
    <label class="sr-only" for="q">${esc(t('search.label'))}</label>
    <input id="q" name="q" value="${esc(opts.q ?? '')}" placeholder="${esc(t('search.placeholder'))}" type="search" autocomplete="off" enterkeyhint="search">
  </form>`}
  <div class="top-actions">
    <button type="button" class="icon-btn" data-theme-toggle aria-label="${esc(t('theme.toggle'))}">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>
    </button>
    <!--LANG-->
    <!--NAV:${active ?? ''}-->
  </div>
</header>
<main id="conteudo">${opts.band ? `<div class="band"><div class="band-in">${opts.band}</div></div>` : ''}<div class="container">${body}</div></main>
<footer class="footer"><p>${esc(t('footer.base'))} · ${process.env.SHOW_DRAFT === 'true'
    ? `${esc(t('footer.community'))} <a href="mailto:${esc(CONTACT_EMAIL)}?subject=${encodeURIComponent(t('footer.contactSubject'))}">${esc(t('footer.contact'))}</a>`
    : esc(t('footer.noLicense'))} · ${new Date().getFullYear()}</p><nav class="legal-links" aria-label="${esc(t('footer.institutional'))}"><a href="/docs">${esc(t('footer.docs'))}</a><a href="/termos">${esc(t('footer.terms'))}</a><a href="/privacidade">${esc(t('footer.privacy'))}</a></nav></footer>
<nav class="bottom-nav" aria-label="${esc(t('nav.main'))}">${home}${artists}${search}<!--ACCT:${active ?? ''}--></nav>
<script src="/app.js?v=${JS_V}" defer></script>
</body></html>`;
}

export function notFound(what: 'notfound.artist' | 'notfound.album' | 'notfound.song' | 'notfound.page' = 'notfound.page'): string {
  return page(t('notfound.title'), `<section class="empty-state"><h1>${esc(t(what))}</h1><p>${esc(t('notfound.hint'))}</p><p><a class="btn" href="/">${esc(t('common.backHome'))}</a></p></section>`);
}

/** Página simples de mensagem (erro, recusa). */
export function messagePage(titleKey: Key, headingKey: Key): string {
  return page(t(titleKey), `<section class="empty-state"><h1>${esc(t(headingKey))}</h1><p><a class="btn" href="/">${esc(t('common.backHome'))}</a></p></section>`);
}

/**
 * Seletor de idioma: <details> com links (funciona sem JavaScript). Cada link passa por /idioma,
 * que grava o cookie e volta para a mesma página.
 */
function langItems(currentUrl: string): string {
  const cur = currentLocale();
  const back = encodeURIComponent(currentUrl.startsWith('/') && !currentUrl.startsWith('//') ? currentUrl : '/');
  return LOCALES.map((l) => `<li><a href="/idioma?l=${l}&amp;volta=${back}" lang="${l}" hreflang="${l}"${l === cur ? ' aria-current="true"' : ''}>${esc(LOCALE_NAMES[l])}</a></li>`).join('');
}

/** Lista de idiomas sempre visível (página da conta). */
export function langSwitcherList(currentUrl: string): string {
  return `<ul class="lang-list" aria-label="${esc(t('lang.label'))}">${langItems(currentUrl)}</ul>`;
}

export function langSwitcher(currentUrl: string): string {
  const cur = currentLocale();
  const items = langItems(currentUrl);
  return `<details class="lang" data-menu>
  <summary class="icon-btn lang-btn" aria-label="${esc(t('lang.choose'))}: ${esc(LOCALE_NAMES[cur])}">${svg(GLOBE)}<span class="lang-code">${cur.toUpperCase()}</span></summary>
  <ul class="lang-menu" aria-label="${esc(t('lang.label'))}">${items}</ul>
</details>`;
}

export interface NavUser { name: string; isAdmin: boolean }

/** Ações do topo: Entrar (visitante) ou Conta, Admin e Sair. O cadastro é oferecido na página de entrada. */
export function navHtml(user: NavUser | null | undefined, active = ''): string {
  if (!user) return `<a class="pill hide-mobile" href="/entrar">${esc(t('nav.signin'))}</a>`;
  const cur = (k: string) => (active === k ? ' aria-current="page"' : '');
  const admin = user.isAdmin ? `<a class="pill hide-mobile" href="/admin"${cur('admin')}>${esc(t('nav.admin'))}</a>` : '';
  return `<a class="pill hide-mobile" href="/conta"${cur('conta')}>${esc(t('nav.account'))}</a>${admin}<form class="logout hide-mobile" action="/sair" method="post"><button type="submit" class="pill">${esc(t('nav.signout'))}</button></form>`;
}

/** Item "Conta" (logado) ou "Entrar" (visitante) das navegações. */
export function accountLink(user: NavUser | null | undefined, active: string): string {
  const cur = active === 'conta' || active === 'admin' ? ' aria-current="page"' : '';
  return user
    ? `<a href="/conta"${cur}>${svg(ICON.conta)}<span>${esc(t('nav.account'))}</span></a>`
    : `<a href="/entrar"${cur}>${svg(ICON.conta)}<span>${esc(t('nav.signin'))}</span></a>`;
}

/** Preenche os marcadores do layout conforme a sessão. */
export function fillNav(html: string, user: NavUser | null | undefined, currentUrl = '/'): string {
  return html
    .replace(/<!--NAV(?::([a-z]*))?-->/, (_m, a?: string) => navHtml(user, a))
    .replace('<!--LANG-->', langSwitcher(currentUrl))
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

/** Subnav da área do desenvolvedor e da administração (links com a página atual marcada). */
export function subnav(label: string, items: { href: string; text: string; current: boolean }[]): string {
  const links = items.map((i) => `<a href="${i.href}"${i.current ? ' aria-current="page"' : ''}>${esc(i.text)}</a>`).join('');
  return `<nav class="subnav" aria-label="${esc(label)}">${links}</nav>`;
}
