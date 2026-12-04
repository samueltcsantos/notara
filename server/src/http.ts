// Helpers HTTP compartilhados: sessão (cookie), guardas de acesso, wrap de async e mensagens por querystring.
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { SESSION_COOKIE, SESSION_TTL_MS } from './services/sessions.ts';

export const wrap = (fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

export const isHttps = (req: Request) => process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';

export function cookieOf(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie ?? '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isHttps(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttps(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

/** Destino seguro após login: só caminhos internos. Vazio se inválido. */
export const safeNext = (n: unknown): string => {
  const v = typeof n === 'string' ? n : '';
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '';
};

/** Página inicial de cada papel. */
export const homeFor = (roles: { isAdmin: boolean }) => (roles.isAdmin ? '/admin' : '/desenvolvedor');

/** Exige sessão ativa. */
export function requireUser(): RequestHandler {
  return (req, res, next) => {
    if (res.locals.user) return next();
    res.redirect(303, `/entrar?next=${encodeURIComponent(req.originalUrl)}`);
  };
}

/** Exige sessão com papel admin. */
export function requireAdmin(): RequestHandler {
  return (req, res, next) => {
    if (res.locals.user?.isAdmin) return next();
    res.redirect(303, `/entrar?next=${encodeURIComponent(req.originalUrl)}`);
  };
}

/** Mensagem de retorno vinda da querystring (?ok= ou ?erro=). Texto curto, escapado pelas views. */
export function flashFrom(q: Record<string, unknown>): { type: 'ok' | 'erro'; text: string } | undefined {
  if (typeof q.ok === 'string' && q.ok) return { type: 'ok', text: q.ok.slice(0, 200) };
  if (typeof q.erro === 'string' && q.erro) return { type: 'erro', text: q.erro.slice(0, 200) };
  return undefined;
}

export const pageParam = (v: unknown): number => Math.max(1, Math.floor(Number(v)) || 1);
