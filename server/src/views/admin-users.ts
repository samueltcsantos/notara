// Administração de usuários e pagamentos.
import { fmtInt, money } from '../config/billing.ts';
import type { PaymentRow, PaymentView } from '../services/payments.ts';
import { toView } from '../services/payments.ts';
import { esc, page, subnav } from './layout.ts';
import { statusLabel } from './developer.ts';

export const adminNav = (current: 'artistas' | 'usuarios' | 'pagamentos') =>
  subnav('Administração', [
    { href: '/admin', text: 'Artistas', current: current === 'artistas' },
    { href: '/admin/usuarios', text: 'Usuários', current: current === 'usuarios' },
    { href: '/admin/pagamentos', text: 'Pagamentos', current: current === 'pagamentos' },
  ]);

const fmt = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

const flashHtml = (flash?: { type: 'ok' | 'erro'; text: string }) =>
  flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';

const pager = (base: string, p: number, size: number, total: number, qs: string) => {
  const pages = Math.max(1, Math.ceil(total / size));
  return `<nav class="pager" aria-label="Paginação">${p > 1 ? `<a href="${base}?${qs}&page=${p - 1}">‹ Anterior</a>` : ''}<span class="muted">Página ${p} de ${pages} · ${fmtInt(total)} no total</span>${p < pages ? `<a href="${base}?${qs}&page=${p + 1}">Próxima ›</a>` : ''}</nav>`;
};

export interface UserRow { id: string; name: string; email: string; status: string; credits: string; created_at: Date; last_login_at: Date | null; roles: string[] }

export function adminUsersPage(
  r: { items: UserRow[]; total: number; page: number; size: number },
  f: { q: string; status: string },
  flash?: { type: 'ok' | 'erro'; text: string },
): string {
  const qs = new URLSearchParams({ q: f.q, status: f.status }).toString();
  const rows = r.items.map((u) => `<tr>
    <td><a href="/admin/usuarios/${esc(u.id)}">${esc(u.name)}</a></td>
    <td>${esc(u.email)}</td>
    <td>${u.status === 'active' ? 'ativo' : u.status === 'suspended' ? '<span class="chip chip-off">suspenso</span>' : esc(u.status)}</td>
    <td>${esc(fmtInt(u.credits))}</td>
    <td>${fmt(u.created_at)}</td>
    <td>${fmt(u.last_login_at)}</td>
  </tr>`).join('');
  return page('Usuários · Admin', `
<section class="admin">
  <h1>Usuários</h1>
  ${adminNav('usuarios')}
  ${flashHtml(flash)}
  <form class="form search-filter" action="/admin/usuarios" method="get" role="search">
    <div class="field"><label for="q">Buscar por nome ou e-mail</label><input id="q" name="q" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="field"><label for="status">Situação</label>
      <select id="status" name="status">
        <option value="">Todas</option>
        <option value="active"${f.status === 'active' ? ' selected' : ''}>Ativas</option>
        <option value="suspended"${f.status === 'suspended' ? ' selected' : ''}>Suspensas</option>
      </select></div>
    <button type="submit" class="btn btn-ghost">Filtrar</button>
  </form>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">Nome</th><th scope="col">E-mail</th><th scope="col">Situação</th><th scope="col">Créditos</th><th scope="col">Criada</th><th scope="col">Último login</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="6" class="muted">Nenhum usuário encontrado.</td></tr>'}</tbody>
  </table></div>
  ${pager('/admin/usuarios', r.page, r.size, r.total, qs)}

  <form class="form" action="/admin/usuarios" method="post">
    <h2>Cadastrar usuário</h2>
    <div class="field"><label for="c-name">Nome</label><input id="c-name" name="name" required maxlength="120"></div>
    <div class="field"><label for="c-email">E-mail</label><input id="c-email" name="email" type="email" required autocapitalize="none"></div>
    <div class="field"><label for="c-pass">Senha inicial (mínimo 8 caracteres)</label><input id="c-pass" name="password" type="password" required minlength="8" autocomplete="new-password"></div>
    <button type="submit" class="btn">Cadastrar</button>
  </form>
</section>`);
}

export interface UserDetail {
  user: { id: string; name: string; email: string; status: string; credits: string; created_at: Date; last_login_at: Date | null; terms_version: string | null; terms_accepted_at: Date | null; roles: string[] };
  keys: { id: string; name: string; prefix: string; created_at: Date; last_used_at: Date | null; revoked_at: Date | null }[];
  entries: { delta: string; kind: string; note: string; created_at: Date }[];
  payments: { id: string; pack_id: string; amount_cents: number; credits: string; status: string; credited: boolean; created_at: Date }[];
}

export function adminUserDetailPage(d: UserDetail, flash?: { type: 'ok' | 'erro'; text: string }): string {
  const u = d.user;
  const active = u.status === 'active';
  const keys = d.keys.map((k) => `<tr><td>${esc(k.name)} <code>${esc(k.prefix)}…</code></td><td>${k.revoked_at ? 'revogada' : 'ativa'}</td><td>${fmt(k.created_at)}</td><td>${fmt(k.last_used_at)}</td></tr>`).join('');
  const entries = d.entries.map((e) => `<tr><td>${fmt(e.created_at)}</td><td>${Number(e.delta) > 0 ? '+' : ''}${esc(fmtInt(e.delta))}</td><td>${e.kind === 'pix' ? 'Pix' : 'Ajuste manual'}</td><td>${esc(e.note)}</td></tr>`).join('');
  const pays = d.payments.map((p) => `<tr><td>${fmt(p.created_at)}</td><td>${esc(money(p.amount_cents))}</td><td>${esc(fmtInt(p.credits))}</td><td>${esc(statusLabel(p.status))}${p.credited ? ' · creditado' : ''}</td></tr>`).join('');
  return page(`${u.name} · Admin`, `
<section class="admin">
  <p><a href="/admin/usuarios">← Usuários</a></p>
  <h1>${esc(u.name)}</h1>
  ${adminNav('usuarios')}
  ${flashHtml(flash)}
  <dl class="facts">
    <dt>E-mail</dt><dd>${esc(u.email)}</dd>
    <dt>Situação</dt><dd>${active ? 'ativo' : 'suspenso'}</dd>
    <dt>Saldo</dt><dd><strong>${esc(fmtInt(u.credits))}</strong> créditos</dd>
    <dt>Criada em</dt><dd>${fmt(u.created_at)}</dd>
    <dt>Último login</dt><dd>${fmt(u.last_login_at)}</dd>
    <dt>Termos aceitos</dt><dd>${u.terms_version ? `${esc(u.terms_version)} em ${fmt(u.terms_accepted_at)}` : '—'}</dd>
  </dl>

  <section class="panel-box" aria-labelledby="h-cred">
    <h2 id="h-cred">Adicionar ou retirar créditos</h2>
    <p class="muted">Use quando um Pix foi pago e o gateway não confirmou o crédito automaticamente. O motivo fica registrado no extrato.</p>
    <form class="form" action="/admin/usuarios/${esc(u.id)}/creditos" method="post">
      <div class="field"><label for="amount">Quantidade de créditos (negativa para retirar)</label><input id="amount" name="amount" type="number" step="1" required inputmode="numeric" placeholder="ex.: 50000"></div>
      <div class="field"><label for="reason">Motivo (obrigatório)</label><input id="reason" name="reason" required minlength="5" maxlength="300" placeholder="ex.: Pix 50 pago em 03/12, gateway não confirmou"></div>
      <button type="submit" class="btn">Aplicar ajuste</button>
    </form>
  </section>

  <section class="panel-box" aria-labelledby="h-acc">
    <h2 id="h-acc">Conta</h2>
    <form action="/admin/usuarios/${esc(u.id)}/situacao" method="post" class="inline-form">
      <input type="hidden" name="status" value="${active ? 'suspended' : 'active'}">
      <button type="submit" class="btn ${active ? 'btn-ghost' : ''}">${active ? 'Suspender conta' : 'Reativar conta'}</button>
    </form>
    <form action="/admin/usuarios/${esc(u.id)}/revogar-chaves" method="post" class="inline-form">
      <button type="submit" class="btn btn-ghost">Revogar todas as chaves</button>
    </form>
    <p class="muted">Conta suspensa não entra no painel e nenhuma chave dela funciona.</p>
  </section>

  <h2>Chaves</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">Chave</th><th scope="col">Status</th><th scope="col">Criada</th><th scope="col">Último uso</th></tr></thead>
    <tbody>${keys || '<tr><td colspan="4" class="muted">Nenhuma chave.</td></tr>'}</tbody></table></div>

  <h2>Extrato de créditos (últimos 30)</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">Data</th><th scope="col">Créditos</th><th scope="col">Origem</th><th scope="col">Motivo</th></tr></thead>
    <tbody>${entries || '<tr><td colspan="4" class="muted">Nenhum movimento.</td></tr>'}</tbody></table></div>

  <h2>Pagamentos (últimos 30)</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">Data</th><th scope="col">Valor</th><th scope="col">Créditos</th><th scope="col">Situação</th></tr></thead>
    <tbody>${pays || '<tr><td colspan="4" class="muted">Nenhum pagamento.</td></tr>'}</tbody></table></div>
</section>`);
}

export function adminPaymentsPage(
  r: { items: (PaymentRow & { user_name: string; user_email: string })[]; total: number; page: number; size: number },
  f: { q: string; status: string },
  totals: { paidCents: number; paidCredits: number; paidCount: number; pending: number },
  flash?: { type: 'ok' | 'erro'; text: string },
): string {
  const qs = new URLSearchParams({ q: f.q, status: f.status }).toString();
  const rows = r.items.map((row) => {
    const v: PaymentView = toView(row);
    return `<tr>
      <td>${fmt(v.createdAt)}</td>
      <td>${esc(row.user_name)}<br><small>${esc(row.user_email)}</small></td>
      <td>${esc(money(v.amountCents))}</td>
      <td>${esc(fmtInt(v.credits))}</td>
      <td>${esc(statusLabel(v.status))}${v.credited ? ' · creditado' : ''}</td>
      <td><code>${esc(v.pixId)}</code></td>
      <td>${v.credited ? '' : `<form action="/admin/pagamentos/${esc(v.id)}/consultar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">Consultar no gateway</button></form>`}</td>
    </tr>`;
  }).join('');
  return page('Pagamentos · Admin', `
<section class="admin">
  <h1>Pagamentos</h1>
  ${adminNav('pagamentos')}
  ${flashHtml(flash)}
  <section class="stats" aria-label="Totais">
    <div class="stat"><span class="stat-label">Recebido</span><strong class="stat-value">${esc(money(totals.paidCents))}</strong><span class="stat-sub">${fmtInt(totals.paidCount)} pagamentos creditados</span></div>
    <div class="stat"><span class="stat-label">Créditos vendidos</span><strong class="stat-value">${fmtInt(totals.paidCredits)}</strong><span class="stat-sub">requisições</span></div>
    <div class="stat"><span class="stat-label">Aguardando</span><strong class="stat-value">${fmtInt(totals.pending)}</strong><span class="stat-sub">Pix pendentes</span></div>
  </section>
  <form class="form search-filter" action="/admin/pagamentos" method="get" role="search">
    <div class="field"><label for="q">Nome, e-mail ou código Pix</label><input id="q" name="q" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="field"><label for="status">Situação</label>
      <select id="status" name="status">
        <option value="">Todas</option>
        ${['PENDING', 'PAID', 'EXPIRED', 'REFUNDED', 'UNDER_DISPUTE', 'LOST'].map((s) => `<option value="${s}"${f.status === s ? ' selected' : ''}>${esc(statusLabel(s))}</option>`).join('')}
      </select></div>
    <button type="submit" class="btn btn-ghost">Filtrar</button>
  </form>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">Criado</th><th scope="col">Usuário</th><th scope="col">Valor</th><th scope="col">Créditos</th><th scope="col">Situação</th><th scope="col">Código Pix</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="muted">Nenhum pagamento.</td></tr>'}</tbody>
  </table></div>
  ${pager('/admin/pagamentos', r.page, r.size, r.total, qs)}
  <p class="muted">Se o gateway confirmar o pagamento, os créditos entram automaticamente. Para pagamentos que o gateway não confirmou, use <a href="/admin/usuarios">Usuários</a> e lance o crédito com o motivo.</p>
</section>`);
}
