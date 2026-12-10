// Área do desenvolvedor: painel de consumo, chaves de API, pagamentos (compra e histórico).
import { PACKS, fmtInt, money, RATE_LIMIT_PER_MIN, CONTACT_EMAIL, KEY_MAX_ACTIVE } from '../config/billing.ts';
import type { ApiKeyView } from '../services/api-keys.ts';
import type { PaymentView } from '../services/payments.ts';
import { t, htmlLang, type Key } from '../i18n/index.ts';
import { esc, page, subnav } from './layout.ts';

type Tab = 'painel' | 'chaves' | 'pagamentos';
const TABS: { id: Tab; href: string; key: Key }[] = [
  { id: 'painel', href: '/desenvolvedor', key: 'dev.tabDash' },
  { id: 'chaves', href: '/desenvolvedor/chaves', key: 'dev.tabKeys' },
  { id: 'pagamentos', href: '/desenvolvedor/pagamentos', key: 'dev.tabPay' },
];
const shell = (active: Tab, title: string, body: string, head?: string) =>
  page(title, `<header class="dev-head"><h1>${esc(title)}</h1></header>
${subnav(t('dev.area'), TABS.map((tab) => ({ href: tab.href, text: t(tab.key), current: tab.id === active })))}
${body}`, { head });

/** Locale do Intl para datas: tagalo e cebuano não têm locale próprio no Intl; usa inglês das Filipinas. */
const dateLocale = (): string => {
  const l = htmlLang();
  return l === 'tl' || l === 'ceb' ? 'en-PH' : l;
};
export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString(dateLocale(), { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

const STATUS_KEY: Record<string, Key> = {
  PENDING: 'status.PENDING', PAID: 'status.PAID', EXPIRED: 'status.EXPIRED', CANCELLED: 'status.CANCELLED',
  REFUNDED: 'status.REFUNDED', UNDER_DISPUTE: 'status.UNDER_DISPUTE', LOST: 'status.LOST',
};
export const statusLabel = (s: string) => (STATUS_KEY[s] ? t(STATUS_KEY[s]) : s);

// ---------- Painel de consumo ----------
export interface DashboardData {
  balance: number;
  req24h: number;
  req30d: number;
  err30d: number;
  spent30d: number;
  avgMs30d: number;
  daily: { day: string; requests: number; charged: number }[];
  byEndpoint: { endpoint: string; requests: number; errors: number }[];
  byKey: { id: string; name: string; prefix: string; revoked: boolean; lastUsedAt: Date | null; requests: number }[];
  creditsAdded: number;
}

/** Gráfico de barras em SVG (atributos, não style inline, por causa da CSP). */
export function barsSvg(days: DashboardData['daily']): string {
  const W = 600, H = 140, PAD = 4;
  const peak = Math.max(0, ...days.map((d) => d.requests));   // o valor real, para o texto
  const total = days.reduce((n, d) => n + d.requests, 0);
  const max = Math.max(1, peak);                               // só para a escala (evita dividir por zero)
  const label = total ? t('dev.barsLabel', { total: fmtInt(total), n: fmtInt(peak) }) : t('dev.barsLabelEmpty');
  const bw = (W - PAD * (days.length - 1)) / days.length;
  const bars = days.map((d, i) => {
    const h = Math.round((d.requests / max) * (H - 18));
    const x = i * (bw + PAD);
    return `<rect x="${x.toFixed(1)}" y="${H - 18 - h}" width="${bw.toFixed(1)}" height="${h}" rx="2"><title>${esc(t('dev.barTitle', { day: d.day, n: fmtInt(d.requests) }))}</title></rect>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${bars}<line x1="0" x2="${W}" y1="${H - 18}" y2="${H - 18}" class="axis"/><text x="0" y="${H - 4}" class="axis-label">${esc(days[0]?.day.slice(5) ?? '')}</text><text x="${W}" y="${H - 4}" text-anchor="end" class="axis-label">${esc(days.at(-1)?.day.slice(5) ?? '')}</text></svg>`;
}

type Flash = { type: 'ok' | 'erro'; text: string };

export function dashboardPage(d: DashboardData, userName: string, flash?: Flash): string {
  const pct = (n: number) => (n.toFixed(1)).replace('.', dateLocale().startsWith('pt') ? ',' : '.') + '%';
  const errRate = d.req30d ? pct((d.err30d / d.req30d) * 100) : '—';
  const low = d.balance < 1000;
  const endpoints = d.byEndpoint.length
    ? `<div class="table-wrap"><table><thead><tr><th scope="col">${t('dev.thEndpoint')}</th><th scope="col">${t('dev.thRequests')}</th><th scope="col">${t('dev.thErrors')}</th></tr></thead>
       <tbody>${d.byEndpoint.map((e) => `<tr><td><code>${esc(e.endpoint)}</code></td><td>${fmtInt(e.requests)}</td><td>${fmtInt(e.errors)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="muted">${t('dev.noRequests30')}</p>`;
  const keys = d.byKey.length
    ? `<div class="table-wrap"><table><thead><tr><th scope="col">${t('dev.thKey')}</th><th scope="col">${t('dev.thStatus')}</th><th scope="col">${t('dev.thRequests30')}</th><th scope="col">${t('dev.thLastUse')}</th></tr></thead>
       <tbody>${d.byKey.map((k) => `<tr><td>${esc(k.name)} <small><code>${esc(k.prefix)}…</code></small></td><td>${t(k.revoked ? 'dev.keyRevoked' : 'dev.keyActive')}</td><td>${fmtInt(k.requests)}</td><td>${fmtDate(k.lastUsedAt)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p class="muted">${t('dev.noKeysHtml')}</p>`;

  return shell('painel', t('dev.tabDash'), `
${flash ? `<p class="flash flash-${flash.type}" role="status">${esc(flash.text)}</p>` : ''}
<section class="stats" aria-label="${esc(t('dev.tabDash'))}">
  <div class="stat ${low ? 'stat-warn' : ''}"><span class="stat-label">${t('dev.stBalance')}</span><strong class="stat-value">${fmtInt(d.balance)}</strong><span class="stat-sub">${t('dev.stBalanceSub')} ${low ? `· ${t('dev.lowBalance')}` : ''}</span></div>
  <div class="stat"><span class="stat-label">${t('dev.st24h')}</span><strong class="stat-value">${fmtInt(d.req24h)}</strong><span class="stat-sub">${t('dev.requestsWord')}</span></div>
  <div class="stat"><span class="stat-label">${t('dev.st30d')}</span><strong class="stat-value">${fmtInt(d.req30d)}</strong><span class="stat-sub">${t('dev.stSpent', { n: fmtInt(d.spent30d) })}</span></div>
  <div class="stat"><span class="stat-label">${t('dev.stErrors')}</span><strong class="stat-value">${esc(errRate)}</strong><span class="stat-sub">${t('dev.stErrorsSub')}</span></div>
  <div class="stat"><span class="stat-label">${t('dev.stAvg')}</span><strong class="stat-value">${fmtInt(d.avgMs30d)} ms</strong><span class="stat-sub">${t('dev.stAvgSub')}</span></div>
</section>
${low ? `<p class="flash flash-erro" role="status">${t('dev.lowBalanceHtml')}</p>` : ''}
<section class="panel-box" aria-labelledby="h-dia"><h2 id="h-dia">${t('dev.byDay')}</h2>${barsSvg(d.daily)}</section>
<section class="panel-box" aria-labelledby="h-ep"><h2 id="h-ep">${t('dev.byEndpoint')}</h2>${endpoints}</section>
<section class="panel-box" aria-labelledby="h-keys"><h2 id="h-keys">${t('dev.byKey')}</h2>${keys}</section>
<p class="muted">${t('dev.rateNoteHtml', { limit: fmtInt(RATE_LIMIT_PER_MIN), credits: fmtInt(d.creditsAdded), name: esc(userName) })}</p>
<p class="muted"><a href="/desenvolvedor/consumo">${t('dev.linkRequests')}</a> · <a href="/docs">${t('docs.title')}</a></p>`);
}

// ---------- Chaves ----------
export function keysPage(keys: ApiKeyView[], flash?: Flash, newKey?: string): string {
  const msg = flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';
  const reveal = newKey
    ? `<section class="reveal" aria-labelledby="h-new">
        <h2 id="h-new">${t('dev.newKeyH')}</h2>
        <p>${t('dev.newKeyWarnHtml')}</p>
        <div class="copy-row"><input id="new-key" readonly value="${esc(newKey)}" aria-label="${esc(t('dev.keyField'))}"><button type="button" class="btn" data-action="copy-value" data-target="new-key">${t('dev.copy')}</button></div>
      </section>`
    : '';
  const rows = keys.map((k) => `<tr>
    <td>${esc(k.name)}</td>
    <td><code>${esc(k.prefix)}…</code></td>
    <td>${fmtDate(k.createdAt)}</td>
    <td>${fmtDate(k.lastUsedAt)}</td>
    <td>${k.revokedAt ? esc(t('dev.revokedOn', { date: fmtDate(k.revokedAt) })) : `<span class="chip">${t('dev.keyActive')}</span>`}</td>
    <td>${k.revokedAt ? '' : `<form action="/desenvolvedor/chaves/${esc(k.id)}/revogar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">${t('dev.revoke')}</button></form>`}</td>
  </tr>`).join('');
  return shell('chaves', t('dev.tabKeys'), `
${msg}${reveal}
<form class="form" action="/desenvolvedor/chaves" method="post">
  <h2>${t('dev.createKeyH')}</h2>
  <div class="field">
    <label for="name">${t('dev.keyNameLabel')}</label>
    <input id="name" name="name" required maxlength="60" placeholder="${esc(t('dev.keyNamePh'))}" autocomplete="off">
  </div>
  <button type="submit" class="btn">${t('dev.genKey')}</button>
  <p class="muted">${t('dev.keyLimitHtml', { max: KEY_MAX_ACTIVE })}</p>
</form>
<h2>${t('dev.yourKeys')}</h2>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('dev.thName')}</th><th scope="col">${t('dev.thPrefix')}</th><th scope="col">${t('dev.thCreated')}</th><th scope="col">${t('dev.thLastUse')}</th><th scope="col">${t('dev.thStatus')}</th><th scope="col"><span class="sr-only">${t('dev.thActions')}</span></th></tr></thead>
  <tbody>${rows || `<tr><td colspan="6" class="muted">${t('dev.noKeys')}</td></tr>`}</tbody>
</table></div>
<p class="muted">${t('dev.revokeNote')}</p>`);
}

// ---------- Pagamentos ----------
export function paymentsPage(history: { items: PaymentView[]; total: number; page: number; size: number }, flash?: string): string {
  const packs = PACKS.map((p) => `<article class="pack">
    <h2>${esc(money(p.priceCents))}</h2>
    <p><strong>${esc(fmtInt(p.credits))}</strong> ${t('dev.requestsWord')}</p>
    <p class="muted">${t('dev.packPay')}</p>
    <form action="/desenvolvedor/pagamentos" method="post">
      <input type="hidden" name="pack_id" value="${esc(p.id)}">
      <button type="submit" class="btn btn-block">${esc(t('dev.payBtn', { price: money(p.priceCents) }))}</button>
    </form>
  </article>`).join('');
  const rows = history.items.map((p) => `<tr>
    <td>${fmtDate(p.createdAt)}</td>
    <td>${esc(money(p.amountCents))}</td>
    <td>${esc(fmtInt(p.credits))}</td>
    <td>${esc(statusLabel(p.status))}</td>
    <td><a href="/desenvolvedor/pagamentos/${esc(p.id)}">${t('dev.open')}</a></td>
  </tr>`).join('');
  const pages = Math.max(1, Math.ceil(history.total / history.size));
  const nav = `<nav class="pager" aria-label="${esc(t('pg.label'))}">${history.page > 1 ? `<a href="?page=${history.page - 1}">‹ ${t('pg.prev')}</a>` : ''}<span class="muted">${t('pg.of', { n: history.page, total: pages })}</span>${history.page < pages ? `<a href="?page=${history.page + 1}">${t('pg.next')} ›</a>` : ''}</nav>`;
  return shell('pagamentos', t('dev.tabPay'), `
${flash ? `<p class="flash flash-erro" role="alert">${esc(flash)}</p>` : ''}
<section aria-labelledby="h-comprar"><h2 id="h-comprar">${t('dev.buyH')}</h2>
  <div class="pack-grid">${packs}</div>
  <p class="muted">${t('dev.noCustomHtml', { email: esc(CONTACT_EMAIL) })}</p>
</section>
<section aria-labelledby="h-hist"><h2 id="h-hist">${t('dev.historyH')}</h2>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">${t('dev.thDate')}</th><th scope="col">${t('dev.thAmount')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('dev.thSituation')}</th><th scope="col"><span class="sr-only">${t('dev.thDetails')}</span></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="5" class="muted">${t('dev.noPayments')}</td></tr>`}</tbody>
  </table></div>
  ${nav}
</section>`);
}

export function paymentDetailPage(p: PaymentView): string {
  const pending = p.status === 'PENDING' && !p.credited;
  const qr = p.brCodeBase64
    ? `<img class="qr" src="${esc(p.brCodeBase64.startsWith('data:') ? p.brCodeBase64 : 'data:image/png;base64,' + p.brCodeBase64)}" alt="${esc(t('dev.qrAlt', { price: money(p.amountCents) }))}" width="260" height="260">`
    : '';
  const copia = p.brCode
    ? `<div class="copy-row"><input id="pix-code" readonly value="${esc(p.brCode)}" aria-label="${esc(t('dev.pixCode'))}"><button type="button" class="btn" data-action="copy-value" data-target="pix-code">${t('dev.copyCode')}</button></div>`
    : '';
  const headline = p.credited
    ? `<p class="flash flash-ok" role="status">${t('dev.flashPaid')}</p>`
    : pending
      ? `<p class="flash" role="status">${t('dev.flashPending')}</p>`
      : `<p class="flash flash-erro" role="status">${esc(t('dev.flashStatus', { status: statusLabel(p.status) }))}</p>`;
  return shell('pagamentos', t('dev.payTitle', { price: money(p.amountCents) }), `
${headline}
<dl class="facts">
  <dt>${t('dev.thAmount')}</dt><dd>${esc(money(p.amountCents))}</dd>
  <dt>${t('dev.thCredits')}</dt><dd>${esc(fmtInt(p.credits))} ${t('dev.requestsWord')}</dd>
  <dt>${t('dev.thSituation')}</dt><dd>${esc(statusLabel(p.status))}</dd>
  <dt>${t('dev.fCreated')}</dt><dd>${fmtDate(p.createdAt)}</dd>
  ${p.expiresAt && pending ? `<dt>${t('dev.fValidUntil')}</dt><dd>${fmtDate(p.expiresAt)}</dd>` : ''}
  <dt>${t('dev.fCode')}</dt><dd><code>${esc(p.pixId)}</code></dd>
</dl>
${pending ? `<section class="pix" aria-labelledby="h-pix">
  <h2 id="h-pix">${t('dev.payH')}</h2>
  ${qr}
  <p>${t('dev.payHelp')}</p>
  ${copia}
  <form action="/desenvolvedor/pagamentos/${esc(p.id)}/verificar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">${t('dev.checkNow')}</button></form>
</section>` : ''}
<p><a href="/desenvolvedor/pagamentos">${t('dev.backPay')}</a></p>`, pending ? '<meta http-equiv="refresh" content="15">' : '');
}

export function requestsPage(r: { items: { created_at: Date; method: string; endpoint: string; status: number; charged: number; duration_ms: number | null; key_name: string | null }[]; total: number; page: number; size: number }): string {
  const rows = r.items.map((i) => `<tr>
    <td>${fmtDate(i.created_at)}</td><td>${esc(i.method)}</td><td><code>${esc(i.endpoint)}</code></td>
    <td>${i.status}</td><td>${i.charged}</td><td>${i.duration_ms ?? '—'} ms</td><td>${esc(i.key_name ?? '—')}</td></tr>`).join('');
  const pages = Math.max(1, Math.ceil(r.total / r.size));
  return shell('painel', t('dev.linkRequests'), `
<p class="muted">${t('dev.reqIntro', { total: fmtInt(r.total) })}</p>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">${t('dev.thDate')}</th><th scope="col">${t('dev.thMethod')}</th><th scope="col">${t('dev.thEndpoint')}</th><th scope="col">${t('dev.thStatus')}</th><th scope="col">${t('dev.thCredits')}</th><th scope="col">${t('dev.thDuration')}</th><th scope="col">${t('dev.thKey')}</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="7" class="muted">${t('dev.noRequests')}</td></tr>`}</tbody>
</table></div>
<nav class="pager" aria-label="${esc(t('pg.label'))}">${r.page > 1 ? `<a href="?page=${r.page - 1}">‹ ${t('pg.prev')}</a>` : ''}<span class="muted">${t('pg.of', { n: r.page, total: pages })}</span>${r.page < pages ? `<a href="?page=${r.page + 1}">${t('pg.next')} ›</a>` : ''}</nav>
<p><a href="/desenvolvedor">${t('dev.backDash')}</a></p>`);
}
