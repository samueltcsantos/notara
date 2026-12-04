// Entrar, cadastrar e sair.
import express from 'express';
import { checkCredentials, createSession, destroySession, loginBlocked, recordLoginFailure, SESSION_COOKIE } from '../services/sessions.ts';
import { signUp, AccountError } from '../services/accounts.ts';
import { clearSessionCookie, cookieOf, homeFor, safeNext, setSessionCookie, wrap } from '../http.ts';
import { loginPage, signupPage } from '../views/auth.ts';

export const sessionRouter = express.Router();

sessionRouter.get('/entrar', (req, res) => {
  if (res.locals.user) return res.redirect(303, safeNext(req.query.next) || homeFor(res.locals.user));
  res.send(loginPage({ next: safeNext(req.query.next) }));
});

sessionRouter.post('/entrar', wrap(async (req, res) => {
  const email = String(req.body.email ?? '').trim().slice(0, 200);
  const password = String(req.body.password ?? '').slice(0, 200);
  const next = safeNext(req.body.next);
  const key = `${req.ip}|${email.toLowerCase()}`;
  const fail = (msg: string, status = 401) => res.status(status).send(loginPage({ next, email, error: msg }));

  if (loginBlocked(key)) return fail('Muitas tentativas. Aguarde 15 minutos e tente de novo.', 429);
  if (!email || !password) return fail('Informe e-mail e senha.', 400);

  const user = await checkCredentials(email, password);
  if (!user) {
    recordLoginFailure(key);
    return fail('E-mail ou senha inválidos.');
  }
  const token = await createSession(user.id, req.ip ?? null, req.headers['user-agent'] ?? null);
  setSessionCookie(req, res, token);
  res.redirect(303, next || homeFor({ isAdmin: user.roles.includes('admin') }));
}));

sessionRouter.get('/cadastrar', (req, res) => {
  if (res.locals.user) return res.redirect(303, homeFor(res.locals.user));
  res.send(signupPage({}));
});

sessionRouter.post('/cadastrar', wrap(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const form = { name: String(body.name ?? ''), email: String(body.email ?? '') };
  let created: { id: string };
  try {
    created = await signUp({ name: body.name, email: body.email, password: body.password, acceptTerms: body.accept_terms });
  } catch (err) {
    if (err instanceof AccountError) return res.status(err.status).send(signupPage({ error: err.message, ...form }));
    throw err;
  }
  // Entra logo após criar a conta.
  const token = await createSession(created.id, req.ip ?? null, req.headers['user-agent'] ?? null);
  setSessionCookie(req, res, token);
  res.redirect(303, '/desenvolvedor?ok=' + encodeURIComponent('Conta criada. Bem-vindo!'));
}));

sessionRouter.post('/sair', wrap(async (req, res) => {
  await destroySession(cookieOf(req, SESSION_COOKIE));
  clearSessionCookie(req, res);
  res.redirect(303, '/');
}));

