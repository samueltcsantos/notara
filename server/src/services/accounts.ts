// Contas: cadastro público, gestão pelo administrador e ajuste manual de créditos.
import { pool } from '../db/pool.ts';
import { hashPassword, normalizeEmail } from './auth.ts';
import { TERMS_VERSION } from '../config/billing.ts';

export class AccountError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');

/** Cadastro público. Exige aceite explícito dos Termos (versão registrada). */
export async function signUp(input: { name: unknown; email: unknown; password: unknown; acceptTerms: unknown }): Promise<{ id: string }> {
  const name = clean(input.name, 120);
  const email = normalizeEmail(clean(input.email, 200));
  const password = typeof input.password === 'string' ? input.password.slice(0, 200) : '';
  if (!name) throw new AccountError('Informe seu nome.');
  if (!EMAIL_RE.test(email)) throw new AccountError('Informe um e-mail válido.');
  if (password.length < 8) throw new AccountError('A senha precisa ter pelo menos 8 caracteres.');
  if (input.acceptTerms !== 'on' && input.acceptTerms !== true) throw new AccountError('Para criar a conta, aceite os Termos de Serviço e a Política de Privacidade.');

  const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) throw new AccountError('Já existe uma conta com este e-mail. Entre com sua senha.', 409);

  const r = await pool.query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, status, terms_version, terms_accepted_at)
     VALUES ($1,$2,$3,'active',$4, now()) RETURNING id`,
    [name, email, await hashPassword(password), TERMS_VERSION],
  );
  await pool.query(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'api_developer') ON CONFLICT DO NOTHING`, [r.rows[0]!.id]);
  return { id: r.rows[0]!.id };
}

// ---------- Administração ----------
export interface UserFilter { q?: string; status?: string; page: number; size: number }

export async function adminListUsers(f: UserFilter) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.q) { params.push(`%${f.q.toLowerCase()}%`); where.push(`(lower(u.email) LIKE $${params.length} OR lower(u.name) LIKE $${params.length})`); }
  if (f.status && ['active', 'suspended', 'pending'].includes(f.status)) { params.push(f.status); where.push(`u.status = $${params.length}`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, total] = await Promise.all([
    pool.query(
      `SELECT u.id, u.name, u.email, u.status, u.credits, u.created_at, u.last_login_at,
              COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') AS roles
         FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id ${w}
        GROUP BY u.id ORDER BY u.created_at DESC LIMIT ${Number(f.size)} OFFSET ${(Number(f.page) - 1) * Number(f.size)}`,
      params,
    ),
    pool.query<{ n: string }>(`SELECT count(*) n FROM users u ${w}`, params),
  ]);
  return { items: rows.rows, total: Number(total.rows[0]!.n) };
}

export async function adminGetUser(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const u = await pool.query(
    `SELECT u.id, u.name, u.email, u.status, u.credits, u.created_at, u.last_login_at, u.terms_version, u.terms_accepted_at,
            COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') AS roles
       FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  if (!u.rows[0]) return null;
  const [keys, entries, payments] = await Promise.all([
    pool.query('SELECT id, name, prefix, created_at, last_used_at, revoked_at FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC', [id]),
    pool.query('SELECT delta, kind, note, created_at FROM credit_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
    pool.query('SELECT id, pack_id, amount_cents, credits, status, credited, created_at FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
  ]);
  return { user: u.rows[0], keys: keys.rows, entries: entries.rows, payments: payments.rows };
}

export async function adminCreateUser(input: { name: unknown; email: unknown; password: unknown }): Promise<{ id: string }> {
  const name = clean(input.name, 120);
  const email = normalizeEmail(clean(input.email, 200));
  const password = typeof input.password === 'string' ? input.password.slice(0, 200) : '';
  if (!name) throw new AccountError('Informe o nome.');
  if (!EMAIL_RE.test(email)) throw new AccountError('E-mail inválido.');
  if (password.length < 8) throw new AccountError('A senha precisa ter pelo menos 8 caracteres.');
  const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) throw new AccountError('Já existe um usuário com este e-mail.', 409);
  const r = await pool.query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, status) VALUES ($1,$2,$3,'active') RETURNING id`,
    [name, email, await hashPassword(password)],
  );
  await pool.query(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'api_developer') ON CONFLICT DO NOTHING`, [r.rows[0]!.id]);
  return { id: r.rows[0]!.id };
}

/** Ativa ou suspende. Suspensa: não entra no painel e nenhuma chave dela funciona. */
export async function adminSetStatus(userId: string, status: 'active' | 'suspended', actorId: string): Promise<boolean> {
  if (userId === actorId && status === 'suspended') throw new AccountError('Você não pode suspender a própria conta.');
  const r = await pool.query(`UPDATE users SET status = $2, updated_at = now() WHERE id = $1`, [userId, status]);
  return (r.rowCount ?? 0) > 0;
}

/**
 * Ajuste manual de créditos pelo administrador (ex.: Pix pago que o gateway não confirmou).
 * Motivo obrigatório. Positivo concede, negativo retira; nunca deixa o saldo negativo.
 */
export async function adminAdjustCredits(userId: string, delta: number, reason: string, actorId: string): Promise<number> {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new AccountError('Informe uma quantidade inteira de créditos diferente de zero.');
  if (Math.abs(delta) > 10_000_000) throw new AccountError('Quantidade acima do limite de 10.000.000 por ajuste.');
  const motivo = clean(reason, 300);
  if (motivo.length < 5) throw new AccountError('Informe o motivo do ajuste (mínimo 5 caracteres).');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const u = await c.query<{ credits: string }>(
      `UPDATE users SET credits = credits + $2, updated_at = now()
        WHERE id = $1 AND credits + $2 >= 0 RETURNING credits`,
      [userId, delta],
    );
    if (!u.rowCount) {
      await c.query('ROLLBACK');
      const exists = await pool.query('SELECT 1 FROM users WHERE id = $1', [userId]);
      throw new AccountError(exists.rowCount ? 'Saldo ficaria negativo.' : 'Usuário não encontrado.', exists.rowCount ? 409 : 404);
    }
    await c.query(
      `INSERT INTO credit_entries (user_id, delta, kind, note, actor_id) VALUES ($1,$2,'admin',$3,$4)`,
      [userId, delta, motivo, actorId],
    );
    await c.query('COMMIT');
    return Number(u.rows[0]!.credits);
  } catch (err) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    c.release();
  }
}

export async function adminRevokeUserKeys(userId: string): Promise<number> {
  const r = await pool.query('UPDATE api_keys SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  return r.rowCount ?? 0;
}
