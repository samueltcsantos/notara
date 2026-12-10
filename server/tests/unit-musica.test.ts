import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Página da música: duração e letra sem caixa de rolagem (QA 2026-12-06, problema 4) ----------
import { songPage } from '../src/views/catalog.ts';

test('página da música mostra a duração e envolve a letra para correr com a página', () => {
  const html = songPage('legiao-urbana', 'Legião Urbana', { id: '00000000-0000-0000-0000-000000000000', title: 'Tempo Perdido', slug: 'tempo-perdido', duration_seconds: 302 },
    null, { plain: 'Todos os dias quando acordo', synced: null });
  assert.ok(html.includes('<span class="sr-only">Duração </span>5:02'));
  assert.ok(html.includes('<div class="song-lyrics">'));
  const semDur = songPage('x', 'X', { id: '00000000-0000-0000-0000-000000000000', title: 'Y', slug: 'y', duration_seconds: null }, null, null);
  assert.ok(!semDur.includes('Duração'));
});
