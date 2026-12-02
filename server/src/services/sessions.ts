import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../db/pool.ts';
import { verifyPassword, normalizeEmail, hashPassword } from './auth.ts';

export const SESSION_COOKIE = 'notara_sid';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 h

export interface SessionUser { id: string; name: string; email: string; roles: string[] }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// Limite de tentativas de login: 5 falhas por (IP, e-mail) em 15 min. Em memória (instância única).
const FAIL_WINDOW_MS = 15 * 60_000;
const FAIL_MAX = 5;
const fails = new Map<string, { count: number; first: number }>();

export function loginBlocked(key: string): boolean {
  const f = fails.get(key);
  if (!f) return false;
  if (Date.now() - f.first > FAIL_WINDOW_MS) { fails.delete(key); return false; }
  return f.count >= FAIL_MAX;
}
function registerFail(key: string): void {
  const f = fails.get(key);
  if (!f || Date.now() - f.first > FAIL_WINDOW_MS) fails.set(key, { count: 1, first: Date.now() });
  else f.count++;
}

/** Valida e-mail/senha. Retorna o usuário com papéis, ou null. Mensagem única para não revelar o e-mail. */
export async function checkCredentials(email: string, password: string): Promise<SessionUser | null> {
  const r = await pool.query(
    `SELECT u.id, u.name, u.email, u.password_hash, COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') roles
       FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id
      WHERE u.email = $1 AND u.status = 'active'
      GROUP BY u.id`,
    [normalizeEmail(email)],
  );
  const row = r.rows[0];
  if (!row) { await hashPassword(password); return null; } // custo constante
  const ok = await verifyPassword(password, row.password_hash);
  return ok ? { id: row.id, name: row.name, email: row.email, roles: row.roles } : null;
}

/** Cria sessão e devolve o token que vai no cookie (o banco guarda só o hash). */
export async function createSession(userId: string, ip: string | null, userAgent: string | null): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent) VALUES ($1,$2,$3,$4,$5)`,
    [userId, sha256(token), new Date(Date.now() + SESSION_TTL_MS), ip, userAgent?.slice(0, 300) ?? null],
  );
  await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
  return token;
}

export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 200) return null;
  const r = await pool.query(
    `SELECT u.id, u.name, u.email, COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') roles
       FROM sessions s
       JOIN users u ON u.id = s.user_id AND u.status = 'active'
       LEFT JOIN user_roles ur ON ur.user_id = u.id
      WHERE s.token_hash = $1 AND s.expires_at > now()
      GROUP BY u.id`,
    [sha256(token)],
  );
  return r.rows[0] ?? null;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

/** Faxina de sessões expiradas (chamada no boot). */
export async function purgeExpiredSessions(): Promise<number> {
  return (await pool.query('DELETE FROM sessions WHERE expires_at <= now()')).rowCount ?? 0;
}

export function recordLoginFailure(key: string) { registerFail(key); }
