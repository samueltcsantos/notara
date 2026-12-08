import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Rodapé: pedido de remoção vira link de e-mail (QA 2026-12-06, problema 5) ----------
import { page } from '../src/views/layout.ts';
import { CONTACT_EMAIL } from '../src/config/billing.ts';

test('rodapé: "entre em contato" é link mailto para o e-mail de contato configurado', () => {
  const old = process.env.SHOW_DRAFT;
  try {
    process.env.SHOW_DRAFT = 'true';
    const html = page('Teste', '<p>x</p>');
    assert.ok(html.includes(`<a href="mailto:${CONTACT_EMAIL}?subject=Pedido%20de%20remo%C3%A7%C3%A3o%20de%20letra">entre em contato</a>`));
    process.env.SHOW_DRAFT = 'false';
    assert.ok(!page('Teste', '<p>x</p>').includes('mailto:'));
  } finally { process.env.SHOW_DRAFT = old; }
});
