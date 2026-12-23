import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Painel de letra: abas e download LRC só quando há tempos ----------
import { lyricsPanel } from '../src/views/catalog.ts';
import { t } from '../src/i18n/index.ts';
import { esc } from '../src/views/layout.ts';

const id = '00000000-0000-0000-0000-000000000000';

test('letra sem tempos: mostra o texto, sem aba nem download .lrc', () => {
  const html = lyricsPanel(id, { plain: 'Ciranda, cirandinha', synced: null });
  assert.ok(html.includes('Ciranda, cirandinha'));
  assert.ok(!html.includes('role="tab"') && !html.includes('.lrc"'));
  assert.ok(html.includes(`/download/letra/${id}.txt`));
});

test('letra com tempos: duas abas, download .lrc e tempo preservado no texto (copiar leva o LRC)', () => {
  const html = lyricsPanel(id, { plain: null, synced: '[00:01.00] Ciranda <b>\n[00:04.50] vamos todos' });
  assert.equal(html.match(/role="tab"/g)?.length, 2);
  assert.ok(html.includes(`/download/letra/${id}.lrc`));
  assert.ok(html.includes('<span class="ts">[00:01.00]</span> Ciranda &lt;b&gt;'));
});

test('sem nenhum texto avisa que a letra não está disponível', () => {
  assert.ok(lyricsPanel(id, { plain: null, synced: null }).includes(esc(t('lyrics.unavailable'))));
});
