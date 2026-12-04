// POST /webhooks/abacatepay?webhookSecret=...  (corpo BRUTO: a assinatura HMAC é sobre os bytes recebidos)
// 503 sem secret configurado (falha fechada, a AbacatePay reenvia) · 401 secret/assinatura inválidos ·
// 400 JSON inválido · 500 erro ao processar (reenviado; o processamento é idempotente) · 200 entregue.
import crypto from 'node:crypto';
import express from 'express';
import { secretConfigured, verifySecret, verifySignature } from '../services/abacatepay.ts';
import { handleWebhook } from '../services/payments.ts';

export const webhookRouter = express.Router();

webhookRouter.post('/abacatepay', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  if (!secretConfigured()) {
    console.error('[webhook] ABACATEPAY_WEBHOOK_SECRET não configurado — recusando (503)');
    return res.status(503).json({ error: 'webhook not configured' });
  }
  if (!verifySecret(req.query.webhookSecret)) return res.status(401).json({ error: 'Unauthorized' });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!verifySignature(raw, req.get('x-webhook-signature'))) return res.status(401).json({ error: 'Invalid signature' });

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw.toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('not object');
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  try {
    const fallbackId = 'sha256:' + crypto.createHash('sha256').update(raw).digest('hex');
    const result = await handleWebhook(payload as Parameters<typeof handleWebhook>[0], fallbackId);
    return res.status(200).json({ ok: true, result });
  } catch (err) {
    console.error('[webhook] erro ao processar', String(payload.event ?? ''), (err as Error).name);
    return res.status(500).json({ error: 'processing error' });
  }
});
