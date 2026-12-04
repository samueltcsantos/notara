// Administração de usuários, créditos e pagamentos (exige papel admin). Artistas ficam em app.ts.
import express from 'express';
import { wrap, requireAdmin, flashFrom, pageParam } from '../http.ts';
import {
  adminAdjustCredits, adminCreateUser, adminGetUser, adminListUsers, adminRevokeUserKeys, adminSetStatus, AccountError,
} from '../services/accounts.ts';
import { adminListPayments, adminSyncPayment, paymentTotals, PaymentError } from '../services/payments.ts';
import { adminPaymentsPage, adminUserDetailPage, adminUsersPage } from '../views/admin-users.ts';
import { statusLabel } from '../views/developer.ts';
import { t } from '../i18n/index.ts';
import { fmtInt } from '../config/billing.ts';

export const adminRouter = express.Router();
adminRouter.use(requireAdmin());

const actor = (res: express.Response): string => res.locals.user.id as string;

/** Volta à página com a mensagem: ok/erro são CHAVES de tradução; vars vão em ?v= (ver flashFrom). */
const back = (res: express.Response, path: string, msg: { ok?: string; erro?: string; vars?: Record<string, string | number> }) => {
  const qs = [msg.ok ? `ok=${encodeURIComponent(msg.ok)}` : `erro=${encodeURIComponent(msg.erro ?? 'err.generic')}`];
  if (msg.vars) qs.push(`v=${encodeURIComponent(JSON.stringify(msg.vars))}`);
  res.redirect(303, `${path}?${qs.join('&')}`);
};

// ---- Usuários ----
adminRouter.get('/usuarios', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 100);
  const status = String(req.query.status ?? '');
  const page = pageParam(req.query.page);
  const size = 20;
  const r = await adminListUsers({ q, status, page, size });
  res.send(adminUsersPage({ ...r, page, size }, { q, status }, flashFrom(req.query as Record<string, unknown>)));
}));

adminRouter.post('/usuarios', wrap(async (req, res) => {
  try {
    await adminCreateUser({ name: req.body.name, email: req.body.email, password: req.body.password });
    back(res, '/admin/usuarios', { ok: 'flash.userCreated' });
  } catch (err) {
    if (err instanceof AccountError) return back(res, '/admin/usuarios', { erro: err.message });
    throw err;
  }
}));

adminRouter.get('/usuarios/:id', wrap(async (req, res) => {
  const d = await adminGetUser(req.params.id);
  if (!d) return res.status(404).send(`<!doctype html><meta charset="utf-8"><title>${t('notfound.title')}</title><p>${t('err.userNotFound')} <a href="/admin/usuarios">${t('common.back')}</a></p>`);
  res.send(adminUserDetailPage(d as Parameters<typeof adminUserDetailPage>[0], flashFrom(req.query as Record<string, unknown>)));
}));

adminRouter.post('/usuarios/:id/creditos', wrap(async (req, res) => {
  const path = `/admin/usuarios/${req.params.id}`;
  const amount = Number(String(req.body.amount ?? '').trim());
  try {
    const saldo = await adminAdjustCredits(req.params.id, amount, String(req.body.reason ?? ''), actor(res));
    back(res, path, {
      ok: 'flash.adjust',
      vars: { amount: `${amount > 0 ? '+' : ''}${fmtInt(amount)}`, balance: fmtInt(saldo) },
    });
  } catch (err) {
    if (err instanceof AccountError) return back(res, path, { erro: err.message });
    throw err;
  }
}));

adminRouter.post('/usuarios/:id/situacao', wrap(async (req, res) => {
  const status = req.body.status === 'active' ? 'active' : 'suspended';
  const path = `/admin/usuarios/${req.params.id}`;
  try {
    const ok = await adminSetStatus(req.params.id, status, actor(res));
    back(res, path, ok ? { ok: status === 'active' ? 'flash.reactivated' : 'flash.suspended' } : { erro: 'err.userNotFound' });
  } catch (err) {
    if (err instanceof AccountError) return back(res, path, { erro: err.message });
    throw err;
  }
}));

adminRouter.post('/usuarios/:id/revogar-chaves', wrap(async (req, res) => {
  const n = await adminRevokeUserKeys(req.params.id);
  back(res, `/admin/usuarios/${req.params.id}`, { ok: 'flash.keysRevoked', vars: { n } });
}));

// ---- Pagamentos ----
adminRouter.get('/pagamentos', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 100);
  const status = String(req.query.status ?? '');
  const page = pageParam(req.query.page);
  const size = 25;
  const [r, totals] = await Promise.all([adminListPayments({ q, status, page, size }), paymentTotals()]);
  res.send(adminPaymentsPage({ ...r, page, size }, { q, status }, totals, flashFrom(req.query as Record<string, unknown>)));
}));

adminRouter.post('/pagamentos/:id/consultar', wrap(async (req, res) => {
  try {
    const p = await adminSyncPayment(req.params.id, actor(res));
    if (!p) return back(res, '/admin/pagamentos', { erro: 'err.paymentNotFound' });
    back(res, '/admin/pagamentos', p.credited
      ? { ok: 'flash.paymentCredited' }
      : { ok: 'flash.paymentStatus', vars: { status: statusLabel(p.status) } });
  } catch (err) {
    if (err instanceof PaymentError) return back(res, '/admin/pagamentos', { erro: err.message });
    throw err;
  }
}));
