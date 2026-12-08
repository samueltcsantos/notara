import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Documentação da API: sem nível gratuito (decisão P2, 2026-12-08) ----------
import { docsPage } from '../src/views/docs.ts';

test('docs: dizem que a API não tem nível gratuito e que ler no site é grátis', () => {
  const html = docsPage();
  assert.ok(html.includes('<strong>não tem nível gratuito</strong>'));
  assert.ok(html.includes('continua grátis'));
});
