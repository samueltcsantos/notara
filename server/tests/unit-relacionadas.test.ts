import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Página da música: "Mais de {artista}" (F3.6) ----------
import { songPage } from '../src/views/catalog.ts';

const song = { id: '00000000-0000-0000-0000-000000000000', title: 'Tempo Perdido', slug: 'tempo-perdido' };

test('página da música lista outras músicas do artista e link para todas', () => {
  const html = songPage('legiao-urbana', 'Legião Urbana', song, null, null, [{ title: 'Pais e Filhos', slug: 'pais-e-filhos' }]);
  assert.ok(html.includes('Mais de Legião Urbana'));
  assert.ok(html.includes('href="/musica/legiao-urbana/pais-e-filhos"'));
  assert.ok(html.includes('Ver todas as músicas de Legião Urbana'));
});

test('sem outras músicas do artista, a seção não aparece', () => {
  assert.ok(!songPage('legiao-urbana', 'Legião Urbana', song, null, null).includes('Mais de Legião Urbana'));
});
