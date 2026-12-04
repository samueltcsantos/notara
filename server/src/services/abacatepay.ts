// Cliente da API v2 da AbacatePay (Pix transparente). Mesmo contrato usado no SONORA.
// setGateway permite trocar o gateway nos testes (fake); em produção é o cliente real.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { gatewayConfig } from '../config/billing.ts';

export class GatewayError extends Error {
  constructor(message: string, public readonly code: 'PAYMENTS_DISABLED' | 'GATEWAY_ERROR') {
    super(message);
  }
}

export interface PixCharge {
  id: string;
  status: string;
  brCode?: string;
  brCodeBase64?: string;
  expiresAt?: string;
  devMode?: boolean;
  paidAmount?: number;
}

export interface Gateway {
  createPix(input: { amountCents: number; description: string; expiresIn: number }): Promise<PixCharge>;
  checkPix(id: string): Promise<PixCharge>;
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<PixCharge> {
  if (!gatewayConfig.key) throw new GatewayError('Pagamento por Pix indisponível no momento.', 'PAYMENTS_DISABLED');
  let res: Response;
  try {
    res = await fetch(`${gatewayConfig.url}${path}`, {
      method,
      headers: { Authorization: `Bearer ${gatewayConfig.key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new GatewayError('Não foi possível falar com o gateway de pagamento.', 'GATEWAY_ERROR');
  }
  const json = (await res.json().catch(() => ({}))) as { data?: PixCharge; error?: unknown };
  if (json.error || !json.data) {
    console.error('[abacatepay]', path, res.status, JSON.stringify(json.error ?? json).slice(0, 300));
    throw new GatewayError('O gateway de pagamento recusou a operação.', 'GATEWAY_ERROR');
  }
  return json.data;
}

const realGateway: Gateway = {
  createPix: ({ amountCents, description, expiresIn }) =>
    call('POST', '/transparents/create', { method: 'PIX', data: { amount: amountCents, expiresIn, description } }),
  checkPix: (id) => call('GET', `/transparents/check?id=${encodeURIComponent(id)}`),
};

let gateway: Gateway = realGateway;
export const setGateway = (g?: Gateway): void => {
  gateway = g ?? realGateway;
};
export const getGateway = (): Gateway => gateway;

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const secretConfigured = (): boolean => Boolean(gatewayConfig.webhookSecret);
/** Secret na URL do webhook (primeira barreira). */
export const verifySecret = (provided: unknown): boolean =>
  typeof provided === 'string' && secretConfigured() && safeEqual(provided, gatewayConfig.webhookSecret);
/** Assinatura HMAC-SHA256 do corpo bruto, com a chave pública da AbacatePay. */
export function verifySignature(rawBody: Buffer, signature: unknown): boolean {
  if (typeof signature !== 'string' || !signature) return false;
  const expected = createHmac('sha256', gatewayConfig.publicKey).update(rawBody).digest('base64');
  return safeEqual(expected, signature.trim());
}
