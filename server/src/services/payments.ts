// Cobranças Pix e entrega dos créditos.
//  - Preço e créditos vêm do pacote (config/billing.ts). O cliente só escolhe o id do pacote.
//  - Crédito idempotente: UPDATE ... WHERE credited = false dentro de uma transação. Webhook, consulta manual e
//    a tela do cliente passam pelo MESMO creditPayment; só um deles concede.
import { pool } from '../db/pool.ts';
import { getGateway, GatewayError, type PixCharge } from './abacatepay.ts';
import { PIX_EXPIRES_SEC, money, packById, type Pack } from '../config/billing.ts';

export class PaymentError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
  }
}

export interface PaymentRow {
  id: string;
  user_id: string;
  pack_id: string;
  pix_id: string;
  amount_cents: number;
  credits: string; // bigint volta como string no pg
  status: string;
  br_code: string;
  br_code_base64: string;
  expires_at: Date | null;
  dev_mode: boolean;
  credited: boolean;
  credited_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface PaymentView {
  id: string;
  packId: string;
  amountCents: number;
  amountLabel: string;
  credits: number;
  status: string; // PENDING | PAID | EXPIRED | REFUNDED | ...
  credited: boolean;
  creditedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  pixId: string;
  devMode: boolean;
  brCode: string | null;
  brCodeBase64: string | null;
}

/** Status exibido: um Pix pendente cujo prazo passou vira EXPIRED. O código só é mostrado enquanto dá para pagar. */
export function toView(p: PaymentRow, now = new Date()): PaymentView {
  const expired = p.status === 'PENDING' && !p.credited && p.expires_at !== null && p.expires_at < now;
  const payable = p.status === 'PENDING' && !p.credited && !expired;
  return {
    id: p.id,
    packId: p.pack_id,
    amountCents: p.amount_cents,
    amountLabel: money(p.amount_cents),
    credits: Number(p.credits),
    status: expired ? 'EXPIRED' : p.status,
    credited: p.credited,
    creditedAt: p.credited_at,
    expiresAt: p.expires_at,
    createdAt: p.created_at,
    pixId: p.pix_id,
    devMode: p.dev_mode,
    brCode: payable ? p.br_code : null,
    brCodeBase64: payable ? p.br_code_base64 : null,
  };
}

export async function createPackPayment(userId: string, packId: string): Promise<PaymentView> {
  const pack: Pack | undefined = packById(packId);
  if (!pack) throw new PaymentError('Escolha um dos pacotes disponíveis.', 400, 'INVALID_PACK');
  let charge: PixCharge;
  try {
    charge = await getGateway().createPix({
      amountCents: pack.priceCents,
      expiresIn: PIX_EXPIRES_SEC,
      description: `NOTARA - ${pack.credits.toLocaleString('pt-BR')} requisições`,
    });
  } catch (err) {
    if (err instanceof GatewayError) throw new PaymentError(err.message, err.code === 'PAYMENTS_DISABLED' ? 503 : 502, err.code);
    throw err;
  }
  const r = await pool.query<PaymentRow>(
    `INSERT INTO payments (user_id, pack_id, pix_id, amount_cents, credits, status, br_code, br_code_base64, expires_at, dev_mode)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      userId, pack.id, charge.id, pack.priceCents, pack.credits, charge.status || 'PENDING',
      charge.brCode ?? '', charge.brCodeBase64 ?? '', charge.expiresAt ? new Date(charge.expiresAt) : new Date(Date.now() + PIX_EXPIRES_SEC * 1000),
      Boolean(charge.devMode),
    ],
  );
  return toView(r.rows[0]!);
}

/** Trava + crédito numa transação. Devolve true se esta chamada concedeu os créditos. */
export async function creditPayment(paymentId: string, actorId: string | null = null): Promise<boolean> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const claimed = await c.query<PaymentRow>(
      `UPDATE payments SET credited = true, credited_at = now(), status = 'PAID', updated_at = now()
        WHERE id = $1 AND credited = false RETURNING *`,
      [paymentId],
    );
    if (!claimed.rowCount) {
      await c.query('ROLLBACK');
      return false;
    }
    const p = claimed.rows[0]!;
    await c.query('UPDATE users SET credits = credits + $2, updated_at = now() WHERE id = $1', [p.user_id, p.credits]);
    await c.query(
      `INSERT INTO credit_entries (user_id, delta, kind, ref_key, note, actor_id) VALUES ($1,$2,'pix',$3,$4,$5)`,
      [p.user_id, p.credits, `pix:${p.pix_id}`, `Pix ${money(p.amount_cents)} · pacote ${p.pack_id}`, actorId],
    );
    await c.query('COMMIT');
    return true;
  } catch (err) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    c.release();
  }
}

/** Consulta o gateway e aplica o status. Se estiver pago, credita. */
export async function syncPayment(p: PaymentRow, actorId: string | null = null): Promise<PaymentRow> {
  let charge: PixCharge;
  try {
    charge = await getGateway().checkPix(p.pix_id);
  } catch (err) {
    if (err instanceof GatewayError) throw new PaymentError(err.message, 502, 'GATEWAY_ERROR');
    throw err;
  }
  const status = charge.status || p.status;
  if (status !== p.status && !p.credited) {
    await pool.query('UPDATE payments SET status = $2, updated_at = now() WHERE id = $1', [p.id, status]);
  }
  if (status === 'PAID') await creditPayment(p.id, actorId);
  return (await pool.query<PaymentRow>('SELECT * FROM payments WHERE id = $1', [p.id])).rows[0]!;
}

export async function getOwnPayment(userId: string, id: string, { sync = true } = {}): Promise<PaymentView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const r = await pool.query<PaymentRow>('SELECT * FROM payments WHERE id = $1 AND user_id = $2', [id, userId]);
  let p = r.rows[0];
  if (!p) return null;
  if (sync && p.status === 'PENDING' && !p.credited) p = await syncPayment(p);
  return toView(p);
}

export async function listOwnPayments(userId: string, page: number, size: number) {
  const [rows, total] = await Promise.all([
    pool.query<PaymentRow>('SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [userId, size, (page - 1) * size]),
    pool.query<{ n: string }>('SELECT count(*) n FROM payments WHERE user_id = $1', [userId]),
  ]);
  return { items: rows.rows.map((r) => toView(r)), total: Number(total.rows[0]!.n) };
}

// ---------- Webhook ----------
const STATUS_EVENTS: Record<string, string> = { refunded: 'REFUNDED', disputed: 'UNDER_DISPUTE', lost: 'LOST' };

export type WebhookOutcome =
  | 'ignored_event' | 'ignored_malformed' | 'ignored_unknown_charge' | 'underpaid_not_credited'
  | 'credited' | 'already_credited' | 'duplicate' | `status_${string}`;

interface WebhookPayload {
  id?: string;
  event?: string;
  data?: { transparent?: { id?: string; paidAmount?: number | string } };
}

export async function handleWebhook(payload: WebhookPayload, fallbackEventId: string): Promise<WebhookOutcome> {
  const eventId = payload.id || fallbackEventId;
  const seen = await pool.query('SELECT 1 FROM webhook_events WHERE event_id = $1', [eventId]);
  if (seen.rowCount) return 'duplicate';

  const outcome = await processEvent(payload);
  // Registra depois de processar: se falhar no meio, a AbacatePay reenvia e o processamento é idempotente.
  await pool.query(
    'INSERT INTO webhook_events (event_id, event, pix_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [eventId, payload.event ?? null, payload.data?.transparent?.id ?? null],
  );
  return outcome;
}

async function processEvent(payload: WebhookPayload): Promise<WebhookOutcome> {
  const [kind, action] = String(payload.event ?? '').split('.');
  const obj = payload.data?.transparent;
  if (kind !== 'transparent' || (action !== 'completed' && !(action! in STATUS_EVENTS))) return 'ignored_event';
  if (!obj?.id) return 'ignored_malformed';

  const r = await pool.query<PaymentRow>('SELECT * FROM payments WHERE pix_id = $1', [String(obj.id)]);
  const p = r.rows[0];
  // A conta AbacatePay é compartilhada com outros sistemas: cobrança que não é nossa não é erro.
  if (!p) return 'ignored_unknown_charge';

  if (action! in STATUS_EVENTS) {
    const status = STATUS_EVENTS[action!]!;
    await pool.query('UPDATE payments SET status = $2, updated_at = now() WHERE id = $1', [p.id, status]);
    console.warn(`[webhook] ${payload.event} pix=${obj.id} — créditos NÃO estornados automaticamente`);
    return `status_${status.toLowerCase()}`;
  }
  const paid = Number(obj.paidAmount) || 0;
  if (paid < p.amount_cents) {
    console.error(`[webhook] valor insuficiente pix=${obj.id}: pago=${paid} esperado=${p.amount_cents}`);
    return 'underpaid_not_credited';
  }
  if (p.credited) return 'already_credited';
  return (await creditPayment(p.id)) ? 'credited' : 'already_credited';
}

// ---------- Admin ----------
export interface AdminPaymentFilter { status?: string; q?: string; page: number; size: number }

export async function adminListPayments(f: AdminPaymentFilter) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.status) { params.push(f.status); where.push(`p.status = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.toLowerCase()}%`); where.push(`(lower(u.email) LIKE $${params.length} OR lower(u.name) LIKE $${params.length} OR p.pix_id LIKE $${params.length})`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const base = `FROM payments p JOIN users u ON u.id = p.user_id ${w}`;
  const [rows, total] = await Promise.all([
    pool.query(`SELECT p.*, u.name AS user_name, u.email AS user_email ${base} ORDER BY p.created_at DESC LIMIT ${f.size} OFFSET ${(f.page - 1) * f.size}`, params),
    pool.query<{ n: string }>(`SELECT count(*) n ${base}`, params),
  ]);
  return { items: rows.rows as (PaymentRow & { user_name: string; user_email: string })[], total: Number(total.rows[0]!.n) };
}

export async function adminSyncPayment(paymentId: string, actorId: string): Promise<PaymentView | null> {
  const r = await pool.query<PaymentRow>('SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!r.rows[0]) return null;
  return toView(await syncPayment(r.rows[0], actorId));
}

export async function paymentTotals() {
  const r = await pool.query<{ cents: string; credits: string; n: string; pending: string }>(
    `SELECT COALESCE(sum(amount_cents) FILTER (WHERE credited), 0) cents,
            COALESCE(sum(credits) FILTER (WHERE credited), 0) credits,
            count(*) FILTER (WHERE credited) n,
            count(*) FILTER (WHERE status = 'PENDING' AND NOT credited) pending
       FROM payments`,
  );
  const row = r.rows[0]!;
  return { paidCents: Number(row.cents), paidCredits: Number(row.credits), paidCount: Number(row.n), pending: Number(row.pending) };
}

