// Área do desenvolvedor: painel de consumo, chaves de API, pagamentos (compra e histórico).
import { PACKS, fmtInt, money, RATE_LIMIT_PER_MIN, CONTACT_EMAIL } from '../config/billing.ts';
import type { ApiKeyView } from '../services/api-keys.ts';
import type { PaymentView } from '../services/payments.ts';
import { esc, page, subnav } from './layout.ts';

type Tab = 'painel' | 'chaves' | 'pagamentos';
const TABS: { id: Tab; href: string; text: string }[] = [
  { id: 'painel', href: '/desenvolvedor', text: 'Painel de consumo' },
  { id: 'chaves', href: '/desenvolvedor/chaves', text: 'Chaves de API' },
  { id: 'pagamentos', href: '/desenvolvedor/pagamentos', text: 'Pagamentos' },
];
const shell = (active: Tab, title: string, body: string, head?: string) =>
  page(title, `<header class="dev-head"><h1>${esc(title)}</h1></header>
${subnav('Área do desenvolvedor', TABS.map((t) => ({ ...t, current: t.id === active })))}
${body}`, { head });

const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Aguardando pagamento', PAID: 'Pago', EXPIRED: 'Expirado', CANCELLED: 'Cancelado', REFUNDED: 'Estornado',
  UNDER_DISPUTE: 'Em contestação', LOST: 'Perdido',
};
export const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;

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
function barsSvg(days: DashboardData['daily']): string {
  const W = 600, H = 140, PAD = 4;
  const max = Math.max(1, ...days.map((d) => d.requests));
  const bw = (W - PAD * (days.length - 1)) / days.length;
  const bars = days.map((d, i) => {
    const h = Math.round((d.requests / max) * (H - 18));
    const x = i * (bw + PAD);
    return `<rect x="${x.toFixed(1)}" y="${H - 18 - h}" width="${bw.toFixed(1)}" height="${h}" rx="2"><title>${esc(d.day)}: ${fmtInt(d.requests)} requisições</title></rect>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Requisições por dia nos últimos 30 dias, pico de ${fmtInt(max)}">${bars}<line x1="0" x2="${W}" y1="${H - 18}" y2="${H - 18}" class="axis"/><text x="0" y="${H - 4}" class="axis-label">${esc(days[0]?.day.slice(5) ?? '')}</text><text x="${W}" y="${H - 4}" text-anchor="end" class="axis-label">${esc(days.at(-1)?.day.slice(5) ?? '')}</text></svg>`;
}

export function dashboardPage(d: DashboardData, userName: string, flash?: { type: 'ok' | 'erro'; text: string }): string {
  const errRate = d.req30d ? ((d.err30d / d.req30d) * 100).toFixed(1).replace('.', ',') + '%' : '—';
  const low = d.balance < 1000;
  const endpoints = d.byEndpoint.length
    ? `<div class="table-wrap"><table><thead><tr><th scope="col">Endpoint</th><th scope="col">Requisições</th><th scope="col">Erros</th></tr></thead>
       <tbody>${d.byEndpoint.map((e) => `<tr><td><code>${esc(e.endpoint)}</code></td><td>${fmtInt(e.requests)}</td><td>${fmtInt(e.errors)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">Nenhuma requisição nos últimos 30 dias.</p>';
  const keys = d.byKey.length
    ? `<div class="table-wrap"><table><thead><tr><th scope="col">Chave</th><th scope="col">Status</th><th scope="col">Requisições (30 dias)</th><th scope="col">Último uso</th></tr></thead>
       <tbody>${d.byKey.map((k) => `<tr><td>${esc(k.name)} <small><code>${esc(k.prefix)}…</code></small></td><td>${k.revoked ? 'revogada' : 'ativa'}</td><td>${fmtInt(k.requests)}</td><td>${fmtDate(k.lastUsedAt)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">Você ainda não criou chaves. <a href="/desenvolvedor/chaves">Criar chave</a>.</p>';

  return shell('painel', 'Painel de consumo', `
${flash ? `<p class="flash flash-${flash.type}" role="status">${esc(flash.text)}</p>` : ''}
<section class="stats" aria-label="Resumo">
  <div class="stat ${low ? 'stat-warn' : ''}"><span class="stat-label">Saldo</span><strong class="stat-value">${fmtInt(d.balance)}</strong><span class="stat-sub">créditos (requisições) ${low ? '· saldo baixo' : ''}</span></div>
  <div class="stat"><span class="stat-label">Últimas 24 h</span><strong class="stat-value">${fmtInt(d.req24h)}</strong><span class="stat-sub">requisições</span></div>
  <div class="stat"><span class="stat-label">Últimos 30 dias</span><strong class="stat-value">${fmtInt(d.req30d)}</strong><span class="stat-sub">${fmtInt(d.spent30d)} créditos consumidos</span></div>
  <div class="stat"><span class="stat-label">Erros (30 dias)</span><strong class="stat-value">${esc(errRate)}</strong><span class="stat-sub">não são cobrados</span></div>
  <div class="stat"><span class="stat-label">Tempo médio</span><strong class="stat-value">${fmtInt(d.avgMs30d)} ms</strong><span class="stat-sub">por requisição</span></div>
</section>
${low ? `<p class="flash flash-erro" role="status">Seu saldo está baixo. <a href="/desenvolvedor/pagamentos">Comprar créditos</a>.</p>` : ''}
<section class="panel-box" aria-labelledby="h-dia"><h2 id="h-dia">Requisições por dia</h2>${barsSvg(d.daily)}</section>
<section class="panel-box" aria-labelledby="h-ep"><h2 id="h-ep">Por endpoint</h2>${endpoints}</section>
<section class="panel-box" aria-labelledby="h-keys"><h2 id="h-keys">Por chave</h2>${keys}</section>
<p class="muted">Limite: ${esc(fmtInt(RATE_LIMIT_PER_MIN))} requisições por minuto por chave. Créditos recebidos no total: ${fmtInt(d.creditsAdded)}. Olá, ${esc(userName)}.</p>
<p class="muted"><a href="/desenvolvedor/consumo">Extrato de requisições</a> · <a href="/docs">Documentação da API</a></p>`);
}

// ---------- Chaves ----------
export function keysPage(keys: ApiKeyView[], flash?: { type: 'ok' | 'erro'; text: string }, newKey?: string): string {
  const msg = flash ? `<p class="flash flash-${flash.type}" role="${flash.type === 'erro' ? 'alert' : 'status'}">${esc(flash.text)}</p>` : '';
  const reveal = newKey
    ? `<section class="reveal" aria-labelledby="h-new">
        <h2 id="h-new">Sua nova chave</h2>
        <p><strong>Copie agora.</strong> Por segurança, ela não será mostrada novamente.</p>
        <div class="copy-row"><input id="new-key" readonly value="${esc(newKey)}" aria-label="Chave de API"><button type="button" class="btn" data-action="copy-value" data-target="new-key">Copiar</button></div>
      </section>`
    : '';
  const rows = keys.map((k) => `<tr>
    <td>${esc(k.name)}</td>
    <td><code>${esc(k.prefix)}…</code></td>
    <td>${fmtDate(k.createdAt)}</td>
    <td>${fmtDate(k.lastUsedAt)}</td>
    <td>${k.revokedAt ? `revogada em ${fmtDate(k.revokedAt)}` : '<span class="chip">ativa</span>'}</td>
    <td>${k.revokedAt ? '' : `<form action="/desenvolvedor/chaves/${esc(k.id)}/revogar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">Revogar</button></form>`}</td>
  </tr>`).join('');
  return shell('chaves', 'Chaves de API', `
${msg}${reveal}
<form class="form" action="/desenvolvedor/chaves" method="post">
  <h2>Criar chave</h2>
  <div class="field">
    <label for="name">Nome da chave (para você identificar)</label>
    <input id="name" name="name" required maxlength="60" placeholder="ex.: site-produção" autocomplete="off">
  </div>
  <button type="submit" class="btn">Gerar chave</button>
  <p class="muted">Até 5 chaves ativas. Para trocar uma chave, gere outra e revogue a antiga.</p>
</form>
<h2>Suas chaves</h2>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">Nome</th><th scope="col">Prefixo</th><th scope="col">Criada</th><th scope="col">Último uso</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
  <tbody>${rows || '<tr><td colspan="6" class="muted">Nenhuma chave ainda.</td></tr>'}</tbody>
</table></div>
<p class="muted">Revogar bloqueia a chave imediatamente. Requisições feitas com ela deixam de ser aceitas.</p>`);
}

// ---------- Pagamentos ----------
export function paymentsPage(history: { items: PaymentView[]; total: number; page: number; size: number }, flash?: string): string {
  const packs = PACKS.map((p) => `<article class="pack">
    <h2>${esc(money(p.priceCents))}</h2>
    <p><strong>${esc(fmtInt(p.credits))}</strong> requisições</p>
    <p class="muted">Pagamento por Pix. Créditos entram na conta após a confirmação.</p>
    <form action="/desenvolvedor/pagamentos" method="post">
      <input type="hidden" name="pack_id" value="${esc(p.id)}">
      <button type="submit" class="btn btn-block">Pagar ${esc(money(p.priceCents))} por Pix</button>
    </form>
  </article>`).join('');
  const rows = history.items.map((p) => `<tr>
    <td>${fmtDate(p.createdAt)}</td>
    <td>${esc(money(p.amountCents))}</td>
    <td>${esc(fmtInt(p.credits))}</td>
    <td>${esc(statusLabel(p.status))}</td>
    <td><a href="/desenvolvedor/pagamentos/${esc(p.id)}">Abrir</a></td>
  </tr>`).join('');
  const pages = Math.max(1, Math.ceil(history.total / history.size));
  const nav = `<nav class="pager" aria-label="Paginação">${history.page > 1 ? `<a href="?page=${history.page - 1}">‹ Anterior</a>` : ''}<span class="muted">Página ${history.page} de ${pages}</span>${history.page < pages ? `<a href="?page=${history.page + 1}">Próxima ›</a>` : ''}</nav>`;
  return shell('pagamentos', 'Pagamentos', `
${flash ? `<p class="flash flash-erro" role="alert">${esc(flash)}</p>` : ''}
<section aria-labelledby="h-comprar"><h2 id="h-comprar">Comprar créditos</h2>
  <div class="pack-grid">${packs}</div>
  <p class="muted">Sem valores personalizados. Dúvidas sobre a cobrança: ${esc(CONTACT_EMAIL)}. Leia a regra de arrependimento nos <a href="/termos#creditos">Termos</a>.</p>
</section>
<section aria-labelledby="h-hist"><h2 id="h-hist">Histórico de pagamentos</h2>
  <div class="table-wrap"><table>
    <thead><tr><th scope="col">Data</th><th scope="col">Valor</th><th scope="col">Créditos</th><th scope="col">Situação</th><th scope="col"><span class="sr-only">Detalhes</span></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="5" class="muted">Nenhum pagamento ainda.</td></tr>'}</tbody>
  </table></div>
  ${nav}
</section>`);
}

export function paymentDetailPage(p: PaymentView): string {
  const pending = p.status === 'PENDING' && !p.credited;
  const qr = p.brCodeBase64
    ? `<img class="qr" src="${esc(p.brCodeBase64.startsWith('data:') ? p.brCodeBase64 : 'data:image/png;base64,' + p.brCodeBase64)}" alt="QR Code do Pix de ${esc(money(p.amountCents))}" width="260" height="260">`
    : '';
  const copia = p.brCode
    ? `<div class="copy-row"><input id="pix-code" readonly value="${esc(p.brCode)}" aria-label="Código Pix copia e cola"><button type="button" class="btn" data-action="copy-value" data-target="pix-code">Copiar código</button></div>`
    : '';
  const headline = p.credited
    ? '<p class="flash flash-ok" role="status">Pagamento confirmado. Os créditos já estão na sua conta.</p>'
    : pending
      ? '<p class="flash" role="status">Aguardando o pagamento. Esta página se atualiza sozinha a cada 15 segundos.</p>'
      : `<p class="flash flash-erro" role="status">Situação: ${esc(statusLabel(p.status))}. Se você pagou e os créditos não aparecem, fale com o suporte informando o código abaixo.</p>`;
  return shell('pagamentos', `Pagamento ${money(p.amountCents)}`, `
${headline}
<dl class="facts">
  <dt>Valor</dt><dd>${esc(money(p.amountCents))}</dd>
  <dt>Créditos</dt><dd>${esc(fmtInt(p.credits))} requisições</dd>
  <dt>Situação</dt><dd>${esc(statusLabel(p.status))}</dd>
  <dt>Criado em</dt><dd>${fmtDate(p.createdAt)}</dd>
  ${p.expiresAt && pending ? `<dt>Válido até</dt><dd>${fmtDate(p.expiresAt)}</dd>` : ''}
  <dt>Código da cobrança</dt><dd><code>${esc(p.pixId)}</code></dd>
</dl>
${pending ? `<section class="pix" aria-labelledby="h-pix">
  <h2 id="h-pix">Pague com Pix</h2>
  ${qr}
  <p>Abra o aplicativo do seu banco, escolha Pix e leia o QR Code, ou copie o código abaixo.</p>
  ${copia}
  <form action="/desenvolvedor/pagamentos/${esc(p.id)}/verificar" method="post" class="inline-form"><button type="submit" class="btn btn-ghost">Já paguei, verificar agora</button></form>
</section>` : ''}
<p><a href="/desenvolvedor/pagamentos">← Voltar aos pagamentos</a></p>`, pending ? '<meta http-equiv="refresh" content="15">' : '');
}

export function requestsPage(r: { items: { created_at: Date; method: string; endpoint: string; status: number; charged: number; duration_ms: number | null; key_name: string | null }[]; total: number; page: number; size: number }): string {
  const rows = r.items.map((i) => `<tr>
    <td>${fmtDate(i.created_at)}</td><td>${esc(i.method)}</td><td><code>${esc(i.endpoint)}</code></td>
    <td>${i.status}</td><td>${i.charged}</td><td>${i.duration_ms ?? '—'} ms</td><td>${esc(i.key_name ?? '—')}</td></tr>`).join('');
  const pages = Math.max(1, Math.ceil(r.total / r.size));
  return shell('painel', 'Extrato de requisições', `
<p class="muted">Últimas requisições à API. ${fmtInt(r.total)} no total. Erros aparecem com cobrança 0.</p>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">Data</th><th scope="col">Método</th><th scope="col">Endpoint</th><th scope="col">Status</th><th scope="col">Créditos</th><th scope="col">Duração</th><th scope="col">Chave</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="7" class="muted">Nenhuma requisição ainda.</td></tr>'}</tbody>
</table></div>
<nav class="pager" aria-label="Paginação">${r.page > 1 ? `<a href="?page=${r.page - 1}">‹ Anterior</a>` : ''}<span class="muted">Página ${r.page} de ${pages}</span>${r.page < pages ? `<a href="?page=${r.page + 1}">Próxima ›</a>` : ''}</nav>
<p><a href="/desenvolvedor">← Voltar ao painel</a></p>`);
}
