import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Busca sem termo: dicas e exemplos (QA 2026-12-06, problema 6) ----------
import { searchPage } from '../src/views/catalog.ts';

test('busca vazia mostra dicas e exemplos clicáveis; com resultados, não', () => {
  const empty = searchPage('', { artists: [], albums: [], songs: [] });
  assert.ok(empty.includes('Dicas de busca'));
  assert.ok(empty.includes('href="/busca?q=Legi%C3%A3o%20Urbana"'));
  const short = searchPage('a', { artists: [], albums: [], songs: [] });
  assert.ok(short.includes('ao menos 2 letras') && short.includes('Dicas de busca'));
  const full = searchPage('queen', { artists: [{ name: 'Queen', slug: 'queen' }], albums: [], songs: [] });
  assert.ok(!full.includes('Dicas de busca'));
});
