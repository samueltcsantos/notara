import { esc, page } from './layout.ts';

export function loginPage(opts: { next: string; email?: string; error?: string }): string {
  const err = opts.error
    ? `<p class="flash flash-erro" role="alert">${esc(opts.error)}</p>` : '';
  return page('Entrar', `
<section class="login">
  <h1>Entrar</h1>
  <p class="muted">Acesse o painel de desenvolvedor, o consumo da API e os seus pagamentos.</p>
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

export function signupPage(opts: { error?: string; name?: string; email?: string }): string {
  const err = opts.error ? `<p class="flash flash-erro" role="alert">${esc(opts.error)}</p>` : '';
  return page('Criar conta', `
<section class="login">
  <h1>Criar conta</h1>
  <p class="muted">Crie sua conta para gerar chaves de API e comprar créditos. Você só paga pelas requisições que fizer.</p>
  ${err}
  <form class="form" action="/cadastrar" method="post" novalidate>
    <div class="field">
      <label for="name">Nome</label>
      <input id="name" name="name" required maxlength="120" autocomplete="name" value="${esc(opts.name ?? '')}">
    </div>
    <div class="field">
      <label for="email">E-mail</label>
      <input id="email" name="email" type="email" autocomplete="username" required value="${esc(opts.email ?? '')}" inputmode="email" autocapitalize="none" spellcheck="false">
    </div>
    <div class="field">
      <label for="password">Senha (mínimo 8 caracteres)</label>
      <input id="password" name="password" type="password" autocomplete="new-password" required minlength="8">
    </div>
    <div class="field check">
      <input id="accept_terms" name="accept_terms" type="checkbox" value="on" required>
      <label for="accept_terms">Li e aceito os <a href="/termos">Termos de Serviço</a> e a <a href="/privacidade">Política de Privacidade</a>.</label>
    </div>
    <button type="submit" class="btn btn-block">Criar conta</button>
  </form>
  <p class="muted">Já tem conta? <a href="/entrar">Entrar</a></p>
</section>`, { description: 'Crie sua conta na NOTARA para usar a API.' });
}
