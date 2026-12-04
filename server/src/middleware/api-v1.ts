// Porta de entrada da API pública (/api/v1). Ordem: chave → conta ativa → limite de taxa → débito → handler.
// Crédito: debitado antes; estornado se a resposta for erro (>= 400) ou se o cliente desistir antes da resposta.
// Sem chave válida (401) nada é registrado: não há conta para atribuir. Com chave válida, toda resposta é registrada
// no consumo, inclusive 402 (sem saldo) e 429 (limite), com cobrança 0.
import type { NextFunction, Request, Response } from 'express';
import { authenticateKey } from '../services/api-keys.ts';
import { checkRate, debitRequest, recordRequest, refundRequest } from '../services/api-usage.ts';
import { RATE_LIMIT_PER_MIN, REQUEST_COST } from '../config/billing.ts';
import { apiError } from '../api/errors.ts';

const bearerOf = (req: Request): string | null => {
  const h = req.get('authorization') ?? '';
  const m = h.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1]! : req.get('x-api-key') ?? null;
};

export function apiKeyGate() {
  const gate = async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerOf(req);
    if (!token) return apiError(res, 401, 'unauthorized', 'Envie sua chave no cabeçalho Authorization: Bearer nt_… (veja /docs).');

    let auth;
    try {
      auth = await authenticateKey(token);
    } catch {
      return apiError(res, 503, 'unavailable', 'Serviço temporariamente indisponível. Tente de novo.');
    }
    if (!auth) return apiError(res, 401, 'invalid_key', 'Chave inválida ou revogada.');
    if (auth.userStatus !== 'active') return apiError(res, 403, 'account_suspended', 'Conta suspensa. Fale com o suporte.');

    // A partir daqui a chave é válida: toda resposta entra no consumo (com cobrança 0 quando não debitada).
    const started = Date.now();
    let charged = 0;
    let settled = false;
    res.once('close', () => {
      if (settled) return;
      settled = true;
      const status = res.writableFinished ? res.statusCode : 499;
      const ok = res.writableFinished && status < 400;
      const endpoint = `${req.baseUrl}${req.route?.path ?? '/(não encontrado)'}`;
      (async () => {
        if (charged && !ok) {
          await refundRequest(auth.userId, charged);
          charged = 0;
        }
        await recordRequest({
          userId: auth.userId,
          keyId: auth.keyId,
          method: req.method,
          endpoint,
          status,
          charged,
          durationMs: Date.now() - started,
        });
      })().catch((err) => console.error('[api] registro de consumo falhou', err?.name ?? 'erro'));
    });

    const rate = checkRate(auth.keyId);
    res.set('X-RateLimit-Limit', String(RATE_LIMIT_PER_MIN));
    res.set('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.set('Retry-After', String(Math.ceil(rate.resetMs / 1000)));
      return apiError(res, 429, 'rate_limited', `Limite de ${RATE_LIMIT_PER_MIN.toLocaleString('pt-BR')} requisições por minuto para esta chave. Aguarde e tente de novo.`);
    }

    const debited = await debitRequest(auth.userId, REQUEST_COST);
    if (!debited) {
      return apiError(res, 402, 'insufficient_credits', 'Saldo de créditos insuficiente. Compre um pacote em /desenvolvedor/pagamentos.');
    }
    charged = REQUEST_COST;
    return next();
  };
  return (req: Request, res: Response, next: NextFunction) => {
    gate(req, res, next).catch(next);
  };
}
