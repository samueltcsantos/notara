import { esc, flashHtml, page } from './layout.ts';

export function loginPage(opts: { next: string; email?: string; error?: string; ok?: string }): string {
  return page('Entrar', `
<section class="auth-card">
  <h1>Entrar</h1>
  <p class="muted">Acesse sua conta Notara.</p>
  ${flashHtml(opts.error ? { type: 'erro', text: opts.error } : opts.ok ? { type: 'ok', text: opts.ok } : undefined)}
  <form class="form" action="/entrar" method="post" novalidate>
    <input type="hidden" name="next" value="${esc(opts.next)}">
    <div class="field">
      <label for="email">E-mail</label>
      <input id="email" name="email" type="email" autocomplete="username" required value="${esc(opts.email ?? '')}" inputmode="email" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password">Senha</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required minlength="8">
    </div>
    <button type="submit" class="btn btn-block">Entrar</button>
  </form>
  <p class="auth-alt">Ainda não tem conta? <a href="/cadastrar?next=${encodeURIComponent(opts.next)}">Criar conta</a></p>
</section>`, { active: 'conta' });
}

export function signupPage(opts: { next: string; name?: string; email?: string; error?: string }): string {
  return page('Criar conta', `
<section class="auth-card">
  <h1>Criar conta</h1>
  <p class="muted">Grátis. Use para salvar suas preferências no Notara.</p>
  ${flashHtml(opts.error ? { type: 'erro', text: opts.error } : undefined)}
  <form class="form" action="/cadastrar" method="post" novalidate>
    <input type="hidden" name="next" value="${esc(opts.next)}">
    <div class="field">
      <label for="name">Nome</label>
      <input id="name" name="name" autocomplete="name" required maxlength="80" value="${esc(opts.name ?? '')}">
    </div>
    <div class="field">
      <label for="email">E-mail</label>
      <input id="email" name="email" type="email" autocomplete="email" required value="${esc(opts.email ?? '')}" inputmode="email" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password">Senha <span class="hint">mínimo 8 caracteres</span></label>
      <input id="password" name="password" type="password" autocomplete="new-password" required minlength="8">
    </div>
    <div class="field">
      <label for="confirm">Confirme a senha</label>
      <input id="confirm" name="confirm" type="password" autocomplete="new-password" required minlength="8">
    </div>
    <button type="submit" class="btn btn-block">Criar conta</button>
  </form>
  <p class="auth-alt">Já tem conta? <a href="/entrar?next=${encodeURIComponent(opts.next)}">Entrar</a></p>
</section>`, { active: 'conta' });
}

export function accountPage(user: { name: string; email: string; isAdmin: boolean }, flash?: { type: 'ok' | 'erro'; text: string }): string {
  return page('Minha conta', `
<header class="page-head"><p class="eyebrow">Conta</p><h1>Olá, ${esc(user.name)}</h1><p class="page-sub">${esc(user.email)}</p></header>
${flashHtml(flash)}
<ul class="list-rows">
  ${user.isAdmin ? '<li><a href="/admin"><b>Painel do administrador</b><span>Editar artistas, fotos e biografias</span></a></li>' : ''}
  <li><a href="/artistas"><b>Explorar artistas</b><span>Discografias e letras</span></a></li>
</ul>
<form action="/sair" method="post" class="logout-block"><button type="submit" class="btn btn-ghost btn-block">Sair da conta</button></form>`, { active: 'conta' });
}

export function forbiddenPage(): string {
  return page('Acesso restrito', `<section class="empty-state"><h1>Acesso restrito</h1><p>Esta área é só para administradores.</p><p><a class="btn" href="/">Voltar ao início</a></p></section>`);
}
