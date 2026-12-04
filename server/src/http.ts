// Helpers HTTP compartilhados pelas áreas autenticadas (desenvolvedor e admin) e pela API.
import type { RequestHandler } from 'express';
import { forbiddenPage } from './views/auth.ts';

export const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

/** Exige sessão. Visitante vai para o login e volta para a página pedida. */
export function requireUser(): RequestHandler {
  return (req, res, next) => {
    if (res.locals.user) return next();
    res.redirect(303, `/entrar?next=${encodeURIComponent(req.originalUrl)}`);
  };
}

/** Exige papel admin. Logado sem papel: 403 (sem loop de login). Mesmo comportamento da administração de artistas. */
export function requireAdmin(): RequestHandler {
  return (req, res, next) => {
    if (res.locals.user?.isAdmin) return next();
    if (res.locals.user) return res.status(403).send(forbiddenPage());
    res.redirect(303, `/entrar?next=${encodeURIComponent(req.originalUrl)}`);
  };
}

/** Mensagem de retorno vinda da querystring (?ok= ou ?erro=), texto curto. */
export function flashFrom(q: Record<string, unknown>): { type: 'ok' | 'erro'; text: string } | undefined {
  if (typeof q.ok === 'string' && q.ok) return { type: 'ok', text: q.ok.slice(0, 200) };
  if (typeof q.erro === 'string' && q.erro) return { type: 'erro', text: q.erro.slice(0, 200) };
  return undefined;
}

export const pageParam = (v: unknown): number => Math.max(1, Math.floor(Number(v)) || 1);
