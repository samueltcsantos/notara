// Débito de créditos por requisição, limite de taxa por chave e consultas do dashboard de consumo.
import { pool } from '../db/pool.ts';
import { RATE_LIMIT_PER_MIN, REQUEST_COST } from '../config/billing.ts';

// ---------- Limite de taxa: janela deslizante por chave (memória; instância única do processo) ----------
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

export interface RateResult { allowed: boolean; remaining: number; resetMs: number }

export function checkRate(keyId: string, now = Date.now(), limit = RATE_LIMIT_PER_MIN): RateResult {
  const list = (hits.get(keyId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= limit) {
    hits.set(keyId, list);
    return { allowed: false, remaining: 0, resetMs: WINDOW_MS - (now - list[0]!) };
  }
  list.push(now);
  hits.set(keyId, list);
  // Limpeza simples para não crescer com chaves antigas.
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1]! >= WINDOW_MS) hits.delete(k);
  return { allowed: true, remaining: limit - list.length, resetMs: WINDOW_MS - (now - list[0]!) };
}

// ---------- Créditos por requisição ----------
/** Debita o custo da requisição de forma atômica. false = saldo insuficiente (ou conta suspensa). */
export async function debitRequest(userId: string, cost = REQUEST_COST): Promise<boolean> {
  const r = await pool.query(
    `UPDATE users SET credits = credits - $2, updated_at = now()
      WHERE id = $1 AND status = 'active' AND credits >= $2`,
    [userId, cost],
  );
  return (r.rowCount ?? 0) > 0;
}

export async function refundRequest(userId: string, cost = REQUEST_COST): Promise<void> {
  await pool.query('UPDATE users SET credits = credits + $2, updated_at = now() WHERE id = $1', [userId, cost]);
}

export interface RecordInput {
  userId: string;
  keyId: string | null;
  method: string;
  endpoint: string;
  status: number;
  charged: number;
  durationMs: number;
}

export async function recordRequest(r: RecordInput): Promise<void> {
  await pool.query(
    `INSERT INTO api_requests (user_id, api_key_id, method, endpoint, status, charged, duration_ms)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [r.userId, r.keyId, r.method, r.endpoint.slice(0, 200), r.status, r.charged, Math.round(r.durationMs)],
  );
}

// ---------- Dashboard ----------
export async function usageDashboard(userId: string) {
  const [balance, totals, daily, byEndpoint, byKey, purchases] = await Promise.all([
    pool.query<{ credits: string }>('SELECT credits FROM users WHERE id = $1', [userId]),
    pool.query(
      `SELECT count(*) FILTER (WHERE created_at > now() - interval '24 hours') req24h,
              count(*) FILTER (WHERE created_at > now() - interval '30 days') req30d,
              count(*) FILTER (WHERE created_at > now() - interval '30 days' AND status >= 400) err30d,
              COALESCE(sum(charged) FILTER (WHERE created_at > now() - interval '30 days'), 0) spent30d,
              COALESCE(avg(duration_ms) FILTER (WHERE created_at > now() - interval '30 days'), 0) avgms30d
         FROM api_requests WHERE user_id = $1`,
      [userId],
    ),
    pool.query(
      `SELECT d::date AS day,
              COALESCE(count(r.id), 0) AS requests,
              COALESCE(sum(r.charged), 0) AS charged
         FROM generate_series((now() - interval '29 days')::date, now()::date, interval '1 day') d
         LEFT JOIN api_requests r ON r.user_id = $1 AND r.created_at::date = d::date
        GROUP BY d ORDER BY d`,
      [userId],
    ),
    pool.query(
      `SELECT endpoint, count(*) AS requests, count(*) FILTER (WHERE status >= 400) AS errors
         FROM api_requests WHERE user_id = $1 AND created_at > now() - interval '30 days'
        GROUP BY endpoint ORDER BY requests DESC LIMIT 10`,
      [userId],
    ),
    pool.query(
      `SELECT k.id, k.name, k.prefix, k.revoked_at, k.last_used_at,
              COALESCE(count(r.id) FILTER (WHERE r.created_at > now() - interval '30 days'), 0) AS requests
         FROM api_keys k LEFT JOIN api_requests r ON r.api_key_id = k.id
        WHERE k.user_id = $1 GROUP BY k.id ORDER BY k.created_at DESC`,
      [userId],
    ),
    pool.query<{ added: string }>(
      `SELECT COALESCE(sum(delta), 0) AS added FROM credit_entries WHERE user_id = $1 AND delta > 0`,
      [userId],
    ),
  ]);
  const t = totals.rows[0]!;
  return {
    balance: Number(balance.rows[0]?.credits ?? 0),
    req24h: Number(t.req24h),
    req30d: Number(t.req30d),
    err30d: Number(t.err30d),
    spent30d: Number(t.spent30d),
    avgMs30d: Math.round(Number(t.avgms30d)),
    daily: daily.rows.map((d) => ({ day: new Date(d.day).toISOString().slice(0, 10), requests: Number(d.requests), charged: Number(d.charged) })),
    byEndpoint: byEndpoint.rows.map((e) => ({ endpoint: e.endpoint as string, requests: Number(e.requests), errors: Number(e.errors) })),
    byKey: byKey.rows.map((k) => ({ id: k.id as string, name: k.name as string, prefix: k.prefix as string, revoked: Boolean(k.revoked_at), lastUsedAt: k.last_used_at as Date | null, requests: Number(k.requests) })),
    creditsAdded: Number(purchases.rows[0]?.added ?? 0),
  };
}

export async function requestLog(userId: string, page: number, size: number) {
  const [rows, total] = await Promise.all([
    pool.query(
      `SELECT r.created_at, r.method, r.endpoint, r.status, r.charged, r.duration_ms, k.name AS key_name
         FROM api_requests r LEFT JOIN api_keys k ON k.id = r.api_key_id
        WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`,
      [userId, size, (page - 1) * size],
    ),
    pool.query<{ n: string }>('SELECT count(*) n FROM api_requests WHERE user_id = $1', [userId]),
  ]);
  return { items: rows.rows, total: Number(total.rows[0]!.n) };
}
