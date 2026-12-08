import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Painel de letra sob demanda (QA 2026-12-06: "Letra ainda não disponível" em todas as faixas) ----------
import { lyricsPanel } from '../src/views/catalog.ts';
import { t } from '../src/i18n/index.ts';
import { esc } from '../src/views/layout.ts';

test('painel sob demanda nasce "Carregando", não "não disponível"; com conteúdo sem LRC avisa de verdade', () => {
  // Compara com as chaves de tradução, não com a redação (que pode mudar, ex. "sincronizada" -> "com tempos").
  const loading = esc(t('lyrics.loading')), unavailable = esc(t('lyrics.unavailable')), noSynced = esc(t('lyrics.noSynced'));
  const lazy = lyricsPanel('00000000-0000-0000-0000-000000000000', null);
  assert.ok(lazy.includes(loading));
  assert.ok(!lazy.includes(unavailable) && !lazy.includes(noSynced));
  const real = lyricsPanel('00000000-0000-0000-0000-000000000000', { plain: 'Só por amor', synced: null });
  assert.ok(real.includes('Só por amor') && real.includes(noSynced));
});
