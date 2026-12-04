// Administração de usuários e pagamentos.
import { fmtInt, money } from '../config/billing.ts';
import type { PaymentRow, PaymentView } from '../services/payments.ts';
import { toView } from '../services/payments.ts';
import { t } from '../i18n/index.ts';
import { esc, page, subnav } from './layout.ts';
import { statusLabel, fmtDate } from './developer.ts';

export const adminNav = (current: 'artistas' | 'usuarios' | 'pagamentos') =>
  subnav(t('adm.navTitle'), [
    { href: '/admin', text: t('admin.title'), current: current === 'artistas' },
    { href: '/admin/usuarios', text: t('adm.navUsers'), current: current === 'usuarios' },
    { href: '/admin/pagamentos', text: t('dev.tabPay'), current: current === 'pagamentos' },
  ]);

const fmt = (d: Date | string | null | undefined) => fmtDate(d);

type Flash = { type: 'ok' | 'erro'; text: string };
const flashHtml = (flash?: Flash) =>
  flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';

const pager = (base: string, p: number, size: number, total: number, qs: string) => {
  const pages = Math.max(1, Math.ceil(total / size));
  return `<nav class="pager" aria-label="${esc(t('pg.label'))}">${p > 1 ? `<a href="${base}?${qs}&page=${p - 1}">‹ ${t('pg.prev')}</a>` : ''}<span class="muted">${t('adm.pageInfo', { n: p, pages, total: fmtInt(total) })}</span>${p < pages ? `<a href="${base}?${qs}&page=${p + 1}">${t('pg.next')} ›</a>` : ''}</nav>`;
};

const situation = (status: string): string =>
  status === 'active' ? t('adm.stActive') : status === 'suspended' ? `<span class="chip chip-off">${t('adm.stSuspended')}</span>` : esc(status);

export interface UserRow { id: string; name: string; email: string; status: string; credits: string; created_at: Date; last_login_at: Date | null; roles: string[] }

export function adminUsersPage(
  r: { items: UserRow[]; total: number; page: number; size: number },
  f: { q: string; status: string },
  flash?: Flash,
): string {
  const qs = new URLSearchParams({ q: f.q, status: f.status }).toString();
  const rows = r.items.map((u) => `<tr>
    <td><a href="/admin/usuarios/${esc(u.id)}">${esc(u.name)}</a></td>
    <td>${esc(u.email)}</td>
    <td>${situation(u.status)}</td>
    <td>${esc(fmtInt(u.credits))}</td>
    <td>${fmt(u.created_at)}</td>
    <td>${fmt(u.last_login_at)}</td>
  </tr>`).join('');
  return page(t('adm.usersPageTitle'), `
<section class="admin">
  <h1>${t('adm.navUsers')}</h1>
  ${adminNav('usuarios')}
  ${flashHtml(flash)}
  <form class="form search-filter" action="/admin/usuarios" method="get" role="search">
    <div class="field"><label for="q">${t('adm.searchNameEmail')}</label><input id="q" name="q" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="field"><label for="status">${t('adm.situation')}</label>
      <select id="status" name="status">
        <option value="">${t('adm.all')}</option>
        <option value="active"${f.status === 'active' ? ' selected' : ''}>${t('adm.active')}</option>
        <option value="suspended"${f.status === 'suspended' ? ' selected' : ''}>${t('adm.suspended')}</option>
      </select></div>
    <button type="submit" class="btn btn-ghost">${t('admin.filterBtn')}</button>
  </form>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">${t('dev.thName')}</th><th scope="col">${t('field.email')}</th><th scope="col">${t('adm.situation')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('dev.thCreated')}</th><th scope="col">${t('adm.thLastLogin')}</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="6" class="muted">${t('adm.noUsers')}</td></tr>`}</tbody>
  </table></div>
  ${pager('/admin/usuarios', r.page, r.size, r.total, qs)}

  <form class="form" action="/admin/usuarios" method="post">
    <h2>${t('adm.createUser')}</h2>
    <div class="field"><label for="c-name">${t('field.name')}</label><input id="c-name" name="name" required maxlength="120"></div>
    <div class="field"><label for="c-email">${t('field.email')}</label><input id="c-email" name="email" type="email" required autocapitalize="none"></div>
    <div class="field"><label for="c-pass">${t('adm.initialPass')}</label><input id="c-pass" name="password" type="password" required minlength="8" autocomplete="new-password"></div>
    <button type="submit" class="btn">${t('adm.createBtn')}</button>
  </form>
</section>`);
}

export interface UserDetail {
  user: { id: string; name: string; email: string; status: string; credits: string; created_at: Date; last_login_at: Date | null; terms_version: string | null; terms_accepted_at: Date | null; roles: string[] };
  keys: { id: string; name: string; prefix: string; created_at: Date; last_used_at: Date | null; revoked_at: Date | null }[];
  entries: { delta: string; kind: string; note: string; created_at: Date }[];
  payments: { id: string; pack_id: string; amount_cents: number; credits: string; status: string; credited: boolean; created_at: Date }[];
}

export function adminUserDetailPage(d: UserDetail, flash?: Flash): string {
  const u = d.user;
  const active = u.status === 'active';
  const keys = d.keys.map((k) => `<tr><td>${esc(k.name)} <code>${esc(k.prefix)}…</code></td><td>${t(k.revoked_at ? 'dev.keyRevoked' : 'dev.keyActive')}</td><td>${fmt(k.created_at)}</td><td>${fmt(k.last_used_at)}</td></tr>`).join('');
  const entries = d.entries.map((e) => `<tr><td>${fmt(e.created_at)}</td><td>${Number(e.delta) > 0 ? '+' : ''}${esc(fmtInt(e.delta))}</td><td>${e.kind === 'pix' ? t('adm.origPix') : t('adm.origManual')}</td><td>${esc(e.note)}</td></tr>`).join('');
  const pays = d.payments.map((p) => `<tr><td>${fmt(p.created_at)}</td><td>${esc(money(p.amount_cents))}</td><td>${esc(fmtInt(p.credits))}</td><td>${esc(statusLabel(p.status))}${p.credited ? ` · ${t('adm.creditedMark')}` : ''}</td></tr>`).join('');
  return page(`${u.name} · Admin`, `
<section class="admin">
  <p><a href="/admin/usuarios">${t('adm.backUsers')}</a></p>
  <h1>${esc(u.name)}</h1>
  ${adminNav('usuarios')}
  ${flashHtml(flash)}
  <dl class="facts">
    <dt>${t('field.email')}</dt><dd>${esc(u.email)}</dd>
    <dt>${t('adm.situation')}</dt><dd>${active ? t('adm.stActive') : t('adm.stSuspended')}</dd>
    <dt>${t('dev.stBalance')}</dt><dd><strong>${esc(fmtInt(u.credits))}</strong> ${t('adm.credits')}</dd>
    <dt>${t('dev.fCreated')}</dt><dd>${fmt(u.created_at)}</dd>
    <dt>${t('adm.thLastLogin')}</dt><dd>${fmt(u.last_login_at)}</dd>
    <dt>${t('adm.fTerms')}</dt><dd>${u.terms_version ? `${esc(u.terms_version)} · ${fmt(u.terms_accepted_at)}` : '—'}</dd>
  </dl>

  <section class="panel-box" aria-labelledby="h-cred">
    <h2 id="h-cred">${t('adm.creditTitle')}</h2>
    <p class="muted">${t('adm.creditHelp')}</p>
    <form class="form" action="/admin/usuarios/${esc(u.id)}/creditos" method="post">
      <div class="field"><label for="amount">${t('adm.amountLbl')}</label><input id="amount" name="amount" type="number" step="1" required inputmode="numeric" placeholder="${esc(t('adm.amountPh'))}"></div>
      <div class="field"><label for="reason">${t('adm.reasonLbl')}</label><input id="reason" name="reason" required minlength="5" maxlength="300" placeholder="${esc(t('adm.reasonPh'))}"></div>
      <button type="submit" class="btn">${t('adm.applyAdj')}</button>
    </form>
  </section>

  <section class="panel-box" aria-labelledby="h-acc">
    <h2 id="h-acc">${t('adm.accountTitle')}</h2>
    <form action="/admin/usuarios/${esc(u.id)}/situacao" method="post" class="inline-form">
      <input type="hidden" name="status" value="${active ? 'suspended' : 'active'}">
      <button type="submit" class="btn ${active ? 'btn-ghost' : ''}">${t(active ? 'adm.suspend' : 'adm.reactivate')}</button>
    </form>
    <form action="/admin/usuarios/${esc(u.id)}/revogar-chaves" method="post" class="inline-form">
      <button type="submit" class="btn btn-ghost">${t('adm.revokeAll')}</button>
    </form>
    <p class="muted">${t('adm.suspendNote')}</p>
  </section>

  <h2>${t('adm.keysH')}</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">${t('dev.thKey')}</th><th scope="col">${t('dev.thStatus')}</th><th scope="col">${t('dev.thCreated')}</th><th scope="col">${t('dev.thLastUse')}</th></tr></thead>
    <tbody>${keys || `<tr><td colspan="4" class="muted">${t('adm.noKeys')}</td></tr>`}</tbody></table></div>

  <h2>${t('adm.ledgerH')}</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">${t('dev.thDate')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('adm.thOrigin')}</th><th scope="col">${t('adm.thReason')}</th></tr></thead>
    <tbody>${entries || `<tr><td colspan="4" class="muted">${t('adm.noMovements')}</td></tr>`}</tbody></table></div>

  <h2>${t('adm.paymentsH')}</h2>
  <div class="table-wrap"><table><thead><tr><th scope="col">${t('dev.thDate')}</th><th scope="col">${t('dev.thAmount')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('dev.thSituation')}</th></tr></thead>
    <tbody>${pays || `<tr><td colspan="4" class="muted">${t('adm.noPayments')}</td></tr>`}</tbody></table></div>
</section>`);
}

export function adminPaymentsPage(
  r: { items: (PaymentRow & { user_name: string; user_email: string })[]; total: number; page: number; size: number },
  f: { q: string; status: string },
  totals: { paidCents: number; paidCredits: number; paidCount: number; pending: number },
  flash?: Flash,
): string {
  const qs = new URLSearchParams({ q: f.q, status: f.status }).toString();
  const rows = r.items.map((row) => {
    const v: PaymentView = toView(row);
    return `<tr>
      <td>${fmt(v.createdAt)}</td>
      <td>${esc(row.user_name)}<br><small>${esc(row.user_email)}</small></td>
      <td>${esc(money(v.amountCents))}</td>
      <td>${esc(fmtInt(v.credits))}</td>
      <td>${esc(statusLabel(v.status))}${v.credited ? ` · ${t('adm.creditedMark')}` : ''}</td>
      <td><code>${esc(v.pixId)}</code></td>
      <td>${v.credited ? '' : `<form action="/admin/pagamentos/${esc(v.id)}/consultar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">${t('adm.consult')}</button></form>`}</td>
    </tr>`;
  }).join('');
  const statuses: string[] = ['PENDING', 'PAID', 'EXPIRED', 'REFUNDED', 'UNDER_DISPUTE', 'LOST'];
  return page(t('adm.paymentsPageTitle'), `
<section class="admin">
  <h1>${t('dev.tabPay')}</h1>
  ${adminNav('pagamentos')}
  ${flashHtml(flash)}
  <section class="stats" aria-label="${esc(t('adm.totalsLabel'))}">
    <div class="stat"><span class="stat-label">${t('adm.totReceived')}</span><strong class="stat-value">${esc(money(totals.paidCents))}</strong><span class="stat-sub">${t('adm.totReceivedSub', { n: fmtInt(totals.paidCount) })}</span></div>
    <div class="stat"><span class="stat-label">${t('adm.totCredits')}</span><strong class="stat-value">${fmtInt(totals.paidCredits)}</strong><span class="stat-sub">${t('dev.requestsWord')}</span></div>
    <div class="stat"><span class="stat-label">${t('adm.totPending')}</span><strong class="stat-value">${fmtInt(totals.pending)}</strong><span class="stat-sub">${t('adm.totPendingSub')}</span></div>
  </section>
  <form class="form search-filter" action="/admin/pagamentos" method="get" role="search">
    <div class="field"><label for="q">${t('adm.searchPay')}</label><input id="q" name="q" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="field"><label for="status">${t('adm.situation')}</label>
      <select id="status" name="status">
        <option value="">${t('adm.all')}</option>
        ${statuses.map((s) => `<option value="${s}"${f.status === s ? ' selected' : ''}>${esc(statusLabel(s))}</option>`).join('')}
      </select></div>
    <button type="submit" class="btn btn-ghost">${t('admin.filterBtn')}</button>
  </form>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">${t('adm.thCreatedAt')}</th><th scope="col">${t('adm.thUser')}</th><th scope="col">${t('dev.thAmount')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('dev.thSituation')}</th><th scope="col">${t('adm.thPixCode')}</th><th scope="col"><span class="sr-only">${t('dev.thActions')}</span></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="7" class="muted">${t('adm.noPayments')}</td></tr>`}</tbody>
  </table></div>
  ${pager('/admin/pagamentos', r.page, r.size, r.total, qs)}
  <p class="muted">${t('adm.payHelpHtml')}</p>
</section>`);
}
