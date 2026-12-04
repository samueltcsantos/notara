// Helpers HTTP compartilhados pelas áreas autenticadas (desenvolvedor e admin) e pela API.
import type { RequestHandler } from 'express';
import { forbiddenPage } from './views/auth.ts';
import { isKey, t } from './i18n/index.ts';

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

/**
 * Mensagem de retorno vinda da querystring (?ok= ou ?erro=). O valor pode ser uma CHAVE de tradução
 * (traduzida no idioma de quem está vendo) com variáveis opcionais em ?v= (JSON); texto livre passa como está.
 */
export function flashFrom(q: Record<string, unknown>): { type: 'ok' | 'erro'; text: string } | undefined {
  const raw = (typeof q.ok === 'string' && q.ok) ? { type: 'ok' as const, key: q.ok }
    : (typeof q.erro === 'string' && q.erro) ? { type: 'erro' as const, key: q.erro }
    : undefined;
  if (!raw) return undefined;
  const vars = parseVars(q.v);
  const text = raw.key.slice(0, 200);
  return { type: raw.type, text: isKey(text) ? t(text, vars) : text };
}

function parseVars(v: unknown): Record<string, string | number> | undefined {
  if (typeof v !== 'string') return undefined;
  try {
    const o = JSON.parse(v) as unknown;
    if (!o || typeof o !== 'object') return undefined;
    return Object.fromEntries(Object.entries(o as Record<string, unknown>).slice(0, 10)
      .filter(([, x]) => typeof x === 'string' || typeof x === 'number')
      .map(([k, x]) => [k, String(x).slice(0, 80)]));
  } catch {
    return undefined;
  }
}

export const pageParam = (v: unknown): number => Math.max(1, Math.floor(Number(v)) || 1);
