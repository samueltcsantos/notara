// Modelo de cobrança da API (ver CLAUDE.md, seção "Cobrança"). Tudo que vale dinheiro mora aqui:
// o cliente escolhe um pacote pelo id; preço e créditos são sempre lidos daqui, nunca do corpo da requisição.
import './env.ts';

export interface Pack {
  id: '50' | '100';
  label: string;
  priceCents: number;
  credits: number;
}

export const PACKS: readonly Pack[] = [
  { id: '50', label: 'R$ 50,00', priceCents: 5000, credits: 50_000 },
  { id: '100', label: 'R$ 100,00', priceCents: 10_000, credits: 100_000 },
];

export const packById = (id: string): Pack | undefined => PACKS.find((p) => p.id === id);

/** Cada requisição à API paga custa 1 crédito. */
export const REQUEST_COST = 1;
/** Limite por chave de API, em requisições por minuto (janela deslizante). */
export const RATE_LIMIT_PER_MIN = Number(process.env.API_RATE_LIMIT_PER_MIN) || 1000;
/** Chaves ativas simultâneas por usuário. */
export const KEY_MAX_ACTIVE = 5;
/** Validade do Pix gerado. */
export const PIX_EXPIRES_SEC = 3600;
/** Versão dos Termos aceitos no cadastro. Trocar quando o texto mudar. */
export const TERMS_VERSION = '2026-12-03';
/** Contato exibido nos Termos e na Política de Privacidade. */
export const CONTACT_EMAIL = process.env.CONTACT_EMAIL || 'contato@otunac.com';

export const gatewayConfig = {
  url: (process.env.ABACATEPAY_URL || 'https://api.abacatepay.com/v2').replace(/\/+$/, ''),
  key: process.env.ABACATEPAY_KEY || '',
  webhookSecret: process.env.ABACATEPAY_WEBHOOK_SECRET || '',
  // Chave pública da AbacatePay (igual para todos os clientes; docs.abacatepay.com/pages/webhooks/security).
  publicKey:
    process.env.ABACATEPAY_PUBLIC_KEY ||
    't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9',
};

/** R$ 50,00 — formato brasileiro, para textos da interface. */
export const money = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
/** 50000 → "50.000" */
export const fmtInt = (n: number | string): string => Number(n).toLocaleString('pt-BR');

/** Endereço público do site (exemplos da documentação). */
export const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://notara.otunac.com').replace(/\/+$/, '');
