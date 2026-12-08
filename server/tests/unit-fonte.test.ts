import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Página da música: fonte da letra e canal de erro/remoção (F3.5) ----------
import { songPage, sourceLine } from '../src/views/catalog.ts';
import { CONTACT_EMAIL } from '../src/config/billing.ts';

const song = { id: '00000000-0000-0000-0000-000000000000', title: 'Tempo Perdido', slug: 'tempo-perdido' };

test('letra do LRCLIB mostra a fonte e o link de erro com a música no assunto', () => {
  const html = songPage('legiao-urbana', 'Legião Urbana', song, null, { plain: 'Todos os dias', synced: null }, [], 'lrclib');
  assert.ok(html.includes('Fonte da letra: LRCLIB, enviada pela comunidade'));
  assert.ok(html.includes(`href="mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Letra: Tempo Perdido — Legião Urbana')}"`));
});

test('sem fonte registrada mostra só o canal; outra fonte aparece sem "comunidade"', () => {
  assert.ok(!sourceLine('X', 'Y', null).includes('Fonte da letra'));
  assert.ok(sourceLine('X', 'Y', null).includes('Informar erro'));
  assert.ok(sourceLine('X', 'Y', 'editora').includes('Fonte da letra: editora'));
  assert.ok(!sourceLine('X', 'Y', 'editora').includes('comunidade'));
});

test('sem letra, a página não mostra a linha de fonte', () => {
  assert.ok(!songPage('x', 'X', song, null, null, [], 'lrclib').includes('lyrics-source'));
});
