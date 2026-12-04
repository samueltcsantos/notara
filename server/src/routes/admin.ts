// Administração (exige sessão com papel admin): artistas (já existia), usuários, créditos e pagamentos.
import express from 'express';
import multer from 'multer';
import { wrap, requireAdmin, flashFrom, pageParam } from '../http.ts';
import { createArtist, listArtists, PHOTO_MAX_BYTES, ValidationError, ConflictError } from '../services/artists.ts';
import {
  adminAdjustCredits, adminCreateUser, adminGetUser, adminListUsers, adminRevokeUserKeys, adminSetStatus, AccountError,
} from '../services/accounts.ts';
import { adminListPayments, adminSyncPayment, paymentTotals, PaymentError } from '../services/payments.ts';
import { adminPage } from '../views/admin.ts';
import { adminPaymentsPage, adminUserDetailPage, adminUsersPage } from '../views/admin-users.ts';
import { fmtInt } from '../config/billing.ts';

export const adminRouter = express.Router();
adminRouter.use(requireAdmin());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });
const back = (res: express.Response, path: string, msg: { ok?: string; erro?: string }) => {
  const qs = msg.ok ? `ok=${encodeURIComponent(msg.ok)}` : `erro=${encodeURIComponent(msg.erro ?? 'Algo deu errado.')}`;
  res.redirect(303, `${path}?${qs}`);
};
const actor = (res: express.Response): string => res.locals.user.id as string;

// ---- Artistas (como antes) ----
adminRouter.get('/', wrap(async (req, res) => {
  const flash = flashFrom(req.query as Record<string, unknown>);
  res.send(adminPage(await listArtists(), flash));
}));

adminRouter.post('/artistas', upload.single('foto'), wrap(async (req, res) => {
  const body = req.body as Record<string, string | undefined>;
  try {
    const r = await createArtist({
      name: body.name ?? '',
      bio: body.bio ?? null,
      countryCode: body.country_code ?? null,
      photo: req.file ? { buffer: req.file.buffer } : null,
    });
    return res.redirect(303, `/admin?ok=${encodeURIComponent(`Artista “${r.slug}” cadastrado.`)}`);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof ConflictError) return back(res, '/admin', { erro: e.message });
    throw e;
  }
}));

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
    back(res, '/admin/usuarios', { ok: 'Usuário cadastrado.' });
  } catch (err) {
    if (err instanceof AccountError) return back(res, '/admin/usuarios', { erro: err.message });
    throw err;
  }
}));

adminRouter.get('/usuarios/:id', wrap(async (req, res) => {
  const d = await adminGetUser(req.params.id);
  if (!d) return res.status(404).send('<!doctype html><meta charset="utf-8"><title>Não encontrado</title><p>Usuário não encontrado. <a href="/admin/usuarios">Voltar</a></p>');
  res.send(adminUserDetailPage(d as Parameters<typeof adminUserDetailPage>[0], flashFrom(req.query as Record<string, unknown>)));
}));

adminRouter.post('/usuarios/:id/creditos', wrap(async (req, res) => {
  const path = `/admin/usuarios/${req.params.id}`;
  const amount = Number(String(req.body.amount ?? '').trim());
  try {
    const saldo = await adminAdjustCredits(req.params.id, amount, String(req.body.reason ?? ''), actor(res));
    back(res, path, { ok: `Ajuste de ${amount > 0 ? '+' : ''}${fmtInt(amount)} créditos aplicado. Saldo: ${fmtInt(saldo)}.` });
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
    back(res, path, ok ? { ok: status === 'active' ? 'Conta reativada.' : 'Conta suspensa.' } : { erro: 'Usuário não encontrado.' });
  } catch (err) {
    if (err instanceof AccountError) return back(res, path, { erro: err.message });
    throw err;
  }
}));

adminRouter.post('/usuarios/:id/revogar-chaves', wrap(async (req, res) => {
  const n = await adminRevokeUserKeys(req.params.id);
  back(res, `/admin/usuarios/${req.params.id}`, { ok: `${n} chave(s) revogada(s).` });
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
    if (!p) return back(res, '/admin/pagamentos', { erro: 'Pagamento não encontrado.' });
    back(res, '/admin/pagamentos', { ok: p.credited ? 'Pagamento confirmado e creditado.' : `Situação no gateway: ${p.status}.` });
  } catch (err) {
    if (err instanceof PaymentError) return back(res, '/admin/pagamentos', { erro: err.message });
    throw err;
  }
}));
