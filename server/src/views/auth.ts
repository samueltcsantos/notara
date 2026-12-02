import { esc, page } from './layout.ts';

export function loginPage(opts: { next: string; email?: string; error?: string }): string {
  const err = opts.error
    ? `<p class="flash flash-erro" role="alert">${esc(opts.error)}</p>` : '';
  return page('Entrar', `
<section class="login">
  <h1>Entrar</h1>
  <p class="muted">Acesso ao painel editorial da Notara.</p>
  ${err}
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
</section>`);
}
