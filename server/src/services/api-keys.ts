// Chaves de API do desenvolvedor. Formato: nt_<32 chars base64url>. O banco guarda só o SHA-256.
import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../db/pool.ts';
import { KEY_MAX_ACTIVE } from '../config/billing.ts';

export const KEY_PREFIX = 'nt_';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export class KeyLimitError extends Error {}

/** Cria uma chave. O texto completo é devolvido só aqui, uma vez. */
export async function createApiKey(userId: string, name: string): Promise<{ key: string; view: ApiKeyView }> {
  const active = await pool.query<{ n: string }>('SELECT count(*) n FROM api_keys WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  if (Number(active.rows[0]!.n) >= KEY_MAX_ACTIVE) {
    throw new KeyLimitError(`Você já tem ${KEY_MAX_ACTIVE} chaves ativas. Revogue uma antes de criar outra.`);
  }
  const key = KEY_PREFIX + randomBytes(24).toString('base64url');
  const prefix = key.slice(0, KEY_PREFIX.length + 6);
  const r = await pool.query(
    `INSERT INTO api_keys (user_id, name, prefix, key_hash) VALUES ($1,$2,$3,$4)
     RETURNING id, name, prefix, created_at, last_used_at, revoked_at`,
    [userId, name, prefix, sha256(key)],
  );
  return { key, view: toView(r.rows[0]) };
}

const toView = (r: any): ApiKeyView => ({
  id: r.id, name: r.name, prefix: r.prefix, createdAt: r.created_at, lastUsedAt: r.last_used_at, revokedAt: r.revoked_at,
});

export async function listApiKeys(userId: string): Promise<ApiKeyView[]> {
  const r = await pool.query(
    'SELECT id, name, prefix, created_at, last_used_at, revoked_at FROM api_keys WHERE user_id = $1 ORDER BY revoked_at IS NOT NULL, created_at DESC',
    [userId],
  );
  return r.rows.map(toView);
}

/** Revoga uma chave do próprio usuário. Devolve false se não existir ou já estiver revogada. */
export async function revokeApiKey(userId: string, keyId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(keyId)) return false;
  const r = await pool.query(
    'UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL',
    [keyId, userId],
  );
  return (r.rowCount ?? 0) > 0;
}

export interface AuthenticatedKey {
  keyId: string;
  userId: string;
  userStatus: string;
}

/** Resolve a chave recebida. Só aceita chave ativa de conta ativa ou suspensa (a suspensão é checada pelo chamador). */
export async function authenticateKey(token: string): Promise<AuthenticatedKey | null> {
  if (!token.startsWith(KEY_PREFIX) || token.length > 200) return null;
  const r = await pool.query(
    `SELECT k.id, k.user_id, u.status
       FROM api_keys k JOIN users u ON u.id = k.user_id
      WHERE k.key_hash = $1 AND k.revoked_at IS NULL`,
    [sha256(token)],
  );
  const row = r.rows[0];
  if (!row) return null;
  // Último uso no máximo 1 vez por minuto, para não escrever a cada requisição.
  void pool.query(
    `UPDATE api_keys SET last_used_at = now() WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`,
    [row.id],
  ).catch(() => undefined);
  return { keyId: row.id, userId: row.user_id, userStatus: row.status };
}
