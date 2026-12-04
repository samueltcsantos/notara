import { esc, flashHtml, langSwitcherList, page } from './layout.ts';
import { t } from '../i18n/index.ts';

export function loginPage(opts: { next: string; email?: string; error?: string; ok?: string }): string {
  return page(t('login.title'), `
<section class="auth-card">
  <h1>${esc(t('login.title'))}</h1>
  <p class="muted">${esc(t('login.sub'))}</p>
  ${flashHtml(opts.error ? { type: 'erro', text: opts.error } : opts.ok ? { type: 'ok', text: opts.ok } : undefined)}
  <form class="form" action="/entrar" method="post" novalidate>
    <input type="hidden" name="next" value="${esc(opts.next)}">
    <div class="field">
      <label for="email">${esc(t('field.email'))}</label>
      <input id="email" name="email" type="email" autocomplete="username" required value="${esc(opts.email ?? '')}" inputmode="email" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password">${esc(t('field.password'))}</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required minlength="8">
    </div>
    <button type="submit" class="btn btn-block">${esc(t('login.title'))}</button>
  </form>
  <p class="auth-alt">${esc(t('login.noAccount'))} <a href="/cadastrar?next=${encodeURIComponent(opts.next)}">${esc(t('nav.signup'))}</a></p>
</section>`, { active: 'conta' });
}

export function signupPage(opts: { next: string; name?: string; email?: string; error?: string }): string {
  return page(t('signup.title'), `
<section class="auth-card">
  <h1>${esc(t('signup.title'))}</h1>
  <p class="muted">${esc(t('signup.sub'))}</p>
  ${flashHtml(opts.error ? { type: 'erro', text: opts.error } : undefined)}
  <form class="form" action="/cadastrar" method="post" novalidate>
    <input type="hidden" name="next" value="${esc(opts.next)}">
    <div class="field">
      <label for="name">${esc(t('field.name'))}</label>
      <input id="name" name="name" autocomplete="name" required maxlength="80" value="${esc(opts.name ?? '')}">
    </div>
    <div class="field">
      <label for="email">${esc(t('field.email'))}</label>
      <input id="email" name="email" type="email" autocomplete="email" required value="${esc(opts.email ?? '')}" inputmode="email" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password">${esc(t('field.password'))} <span class="hint">${esc(t('field.passwordHint'))}</span></label>
      <input id="password" name="password" type="password" autocomplete="new-password" required minlength="8">
    </div>
    <div class="field">
      <label for="confirm">${esc(t('field.confirm'))}</label>
      <input id="confirm" name="confirm" type="password" autocomplete="new-password" required minlength="8">
    </div>
    <div class="field check">
      <input id="accept_terms" name="accept_terms" type="checkbox" value="on" required>
      <label for="accept_terms">Li e aceito os <a href="/termos">Termos de Serviço</a> e a <a href="/privacidade">Política de Privacidade</a>.</label>
    </div>
    <button type="submit" class="btn btn-block">${esc(t('signup.title'))}</button>
  </form>
  <p class="auth-alt">${esc(t('signup.haveAccount'))} <a href="/entrar?next=${encodeURIComponent(opts.next)}">${esc(t('nav.signin'))}</a></p>
</section>`, { active: 'conta' });
}

export function accountPage(user: { name: string; email: string; isAdmin: boolean }, flash?: { type: 'ok' | 'erro'; text: string }): string {
  return page(t('account.title'), `
<header class="page-head"><p class="eyebrow">${esc(t('account.eyebrow'))}</p><h1>${esc(t('account.hello', { name: user.name }))}</h1><p class="page-sub">${esc(user.email)}</p></header>
${flashHtml(flash)}
<ul class="list-rows">
  <li><a href="/desenvolvedor"><b>Área do desenvolvedor</b><span>Chaves de API, consumo, pagamentos e documentação</span></a></li>
  ${user.isAdmin ? `<li><a href="/admin"><b>${esc(t('account.admin'))}</b><span>${esc(t('account.adminSub'))}</span></a></li>` : ''}
  <li><a href="/artistas"><b>${esc(t('account.explore'))}</b><span>${esc(t('account.exploreSub'))}</span></a></li>
</ul>
<section class="form-box lang-box">
  <h2>${esc(t('account.language'))}</h2>
  ${langSwitcherList('/conta')}
</section>
<form action="/sair" method="post" class="logout-block"><button type="submit" class="btn btn-ghost btn-block">${esc(t('account.signout'))}</button></form>`, { active: 'conta' });
}

export function forbiddenPage(): string {
  return page(t('forbidden.title'), `<section class="empty-state"><h1>${esc(t('forbidden.title'))}</h1><p>${esc(t('forbidden.text'))}</p><p><a class="btn" href="/">${esc(t('common.backHome'))}</a></p></section>`);
}
