// Área do desenvolvedor (exige sessão): painel de consumo, chaves, pagamentos.
import express from 'express';
import { wrap, requireUser, flashFrom, pageParam } from '../http.ts';
import { createApiKey, listApiKeys, revokeApiKey, KeyLimitError } from '../services/api-keys.ts';
import { requestLog, usageDashboard } from '../services/api-usage.ts';
import { createPackPayment, getOwnPayment, listOwnPayments, PaymentError } from '../services/payments.ts';
import { dashboardPage, keysPage, paymentDetailPage, paymentsPage, requestsPage } from '../views/developer.ts';
import { t } from '../i18n/index.ts';

export const developerRouter = express.Router();
developerRouter.use(requireUser());

const uid = (res: express.Response): string => res.locals.user.id as string;

/** Volta com mensagem: ok/erro são CHAVES de tradução (ver flashFrom). */
const back = (res: express.Response, path: string, msg: { ok?: string; erro?: string }) => {
  const qs = msg.ok ? `ok=${encodeURIComponent(msg.ok)}` : `erro=${encodeURIComponent(msg.erro ?? 'err.generic')}`;
  res.redirect(303, `${path}?${qs}`);
};

// ---- Painel ----
developerRouter.get('/', wrap(async (req, res) => {
  const d = await usageDashboard(uid(res));
  res.send(dashboardPage(d, res.locals.user.name, flashFrom(req.query as Record<string, unknown>)));
}));

developerRouter.get('/consumo', wrap(async (req, res) => {
  const page = pageParam(req.query.page);
  const size = 25;
  const r = await requestLog(uid(res), page, size);
  res.send(requestsPage({ items: r.items, total: r.total, page, size }));
}));

// ---- Chaves ----
developerRouter.get('/chaves', wrap(async (req, res) => {
  const keys = await listApiKeys(uid(res));
  res.send(keysPage(keys, flashFrom(req.query as Record<string, unknown>)));
}));

developerRouter.post('/chaves', wrap(async (req, res) => {
  const name = String(req.body.name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
  if (!name) return back(res, '/desenvolvedor/chaves', { erro: 'err.keyName' });
  try {
    const { key } = await createApiKey(uid(res), name);
    const keys = await listApiKeys(uid(res));
    res.set('Cache-Control', 'no-store'); // a chave aparece só nesta resposta
    res.send(keysPage(keys, { type: 'ok', text: t('dev.keyCreated') }, key));
  } catch (err) {
    if (err instanceof KeyLimitError) return back(res, '/desenvolvedor/chaves', { erro: err.message });
    throw err;
  }
}));

developerRouter.post('/chaves/:id/revogar', wrap(async (req, res) => {
  const ok = await revokeApiKey(uid(res), req.params.id);
  back(res, '/desenvolvedor/chaves', ok ? { ok: 'flash.keyRevoked' } : { erro: 'err.keyNotFound' });
}));

// ---- Pagamentos ----
developerRouter.get('/pagamentos', wrap(async (req, res) => {
  const page = pageParam(req.query.page);
  const size = 10;
  const h = await listOwnPayments(uid(res), page, size);
  const flash = flashFrom(req.query as Record<string, unknown>);
  res.send(paymentsPage({ ...h, page, size }, flash?.type === 'erro' ? flash.text : undefined));
}));

developerRouter.post('/pagamentos', wrap(async (req, res) => {
  try {
    const p = await createPackPayment(uid(res), String(req.body.pack_id ?? ''));
    res.redirect(303, `/desenvolvedor/pagamentos/${p.id}`);
  } catch (err) {
    if (err instanceof PaymentError) return back(res, '/desenvolvedor/pagamentos', { erro: err.message });
    throw err;
  }
}));

developerRouter.get('/pagamentos/:id', wrap(async (req, res) => {
  // Se o gateway estiver fora, mostra o último estado conhecido em vez de erro.
  const p = await getOwnPayment(uid(res), req.params.id).catch(() => getOwnPayment(uid(res), req.params.id, { sync: false }));
  if (!p) return res.status(404).send(`<!doctype html><meta charset="utf-8"><title>${t('notfound.title')}</title><p>${t('err.paymentNotFound')} <a href="/desenvolvedor/pagamentos">${t('common.back')}</a></p>`);
  res.send(paymentDetailPage(p));
}));

developerRouter.post('/pagamentos/:id/verificar', wrap(async (req, res) => {
  try {
    const p = await getOwnPayment(uid(res), req.params.id);
    if (!p) return back(res, '/desenvolvedor/pagamentos', { erro: 'err.paymentNotFound' });
    if (p.credited) return back(res, '/desenvolvedor', { ok: 'dev.flashPaid' });
    res.redirect(303, `/desenvolvedor/pagamentos/${p.id}`);
  } catch (err) {
    if (err instanceof PaymentError) return back(res, `/desenvolvedor/pagamentos/${req.params.id}`, { erro: err.message });
    throw err;
  }
}));
