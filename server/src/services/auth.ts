import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool } from '../db/pool.ts';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number }) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

// Formato: scrypt$N$r$p$salt_b64$hash_b64
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEYLEN, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const normalizeEmail = (e: string): string => e.trim().toLowerCase();

/**
 * Cria/atualiza o administrador no boot. Idempotente: se a senha mudar em ADMIN_PASSWORD,
 * o hash é trocado; se o usuário já existir, nada além do hash/papel é alterado.
 * Sem ADMIN_EMAIL/ADMIN_PASSWORD, não cria nada (e avisa).
 */
export async function ensureAdminUser(env: NodeJS.ProcessEnv = process.env): Promise<{ status: 'created' | 'updated' | 'unchanged' | 'skipped' }> {
  const email = env.ADMIN_EMAIL ? normalizeEmail(env.ADMIN_EMAIL) : '';
  const password = env.ADMIN_PASSWORD ?? '';
  if (!email || !password) {
    console.warn('[boot] ADMIN_EMAIL/ADMIN_PASSWORD ausentes: administrador não configurado.');
    return { status: 'skipped' };
  }
  if (password.length < 8) throw new Error('ADMIN_PASSWORD deve ter ao menos 8 caracteres.');

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const found = await c.query('SELECT id, password_hash FROM users WHERE email = $1 FOR UPDATE', [email]);
    let status: 'created' | 'updated' | 'unchanged';
    let userId: string;
    if (!found.rowCount) {
      const ins = await c.query(
        `INSERT INTO users (name, email, password_hash, status) VALUES ('Administrador', $1, $2, 'active') RETURNING id`,
        [email, await hashPassword(password)],
      );
      userId = ins.rows[0].id; status = 'created';
    } else {
      userId = found.rows[0].id;
      const same = await verifyPassword(password, found.rows[0].password_hash);
      if (same) status = 'unchanged';
      else {
        await c.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, await hashPassword(password)]);
        status = 'updated';
      }
    }
    await c.query(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT DO NOTHING`, [userId]);
    await c.query('COMMIT');
    console.log(`[boot] administrador ${status}`); // sem e-mail nem senha nos logs
    return { status };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export class SignupError extends Error {}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Valida os dados de cadastro (puro, testável). Lança SignupError com mensagem para o usuário. */
export function validateSignup(input: { name: string; email: string; password: string; confirm: string }) {
  const name = input.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);
  const email = normalizeEmail(input.email);
  if (name.length < 2) throw new SignupError('Informe seu nome.');
  if (!EMAIL_RE.test(email) || email.length > 200) throw new SignupError('Informe um e-mail válido.');
  if (input.password.length < 8) throw new SignupError('A senha precisa ter ao menos 8 caracteres.');
  if (input.password.length > 200) throw new SignupError('Senha longa demais.');
  if (input.password !== input.confirm) throw new SignupError('As senhas não conferem.');
  return { name, email, password: input.password };
}

/** Cadastro público: cria usuário comum (papel "user"). Nunca concede admin. */
export async function registerUser(input: { name: string; email: string; password: string; confirm: string }): Promise<{ id: string }> {
  const v = validateSignup(input);
  const hash = await hashPassword(v.password);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `INSERT INTO users (name, email, password_hash, status) VALUES ($1,$2,$3,'active')
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [v.name, v.email, hash],
    );
    if (!r.rowCount) throw new SignupError('Este e-mail já tem cadastro. Entre com sua senha.');
    await c.query(`INSERT INTO user_roles (user_id, role) VALUES ($1, 'user')`, [r.rows[0].id]);
    await c.query('COMMIT');
    return { id: r.rows[0].id };
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/** Autentica por e-mail/senha e exige papel admin. Não revela se o e-mail existe. */
export async function authenticateAdmin(email: string, password: string): Promise<boolean> {
  const r = await pool.query(
    `SELECT u.password_hash FROM users u
       JOIN user_roles ur ON ur.user_id = u.id AND ur.role = 'admin'
      WHERE u.email = $1 AND u.status = 'active'`,
    [normalizeEmail(email)],
  );
  const row = r.rows[0];
  if (!row) {
    await hashPassword(password); // custo constante, evita enumeração por tempo
    return false;
  }
  return verifyPassword(password, row.password_hash);
}
