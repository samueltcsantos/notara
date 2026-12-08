import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Gráfico de requisições: texto alternativo fiel aos dados (QA 2026-12-06, problema 6) ----------
import { barsSvg } from '../src/views/developer.ts';

test('gráfico: sem requisições não diz "pico de 1"; com dados diz total e pico reais', () => {
  const zero = barsSvg(Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, requests: 0 })) as never);
  assert.ok(zero.includes('aria-label="Requisições por dia nos últimos 30 dias: nenhuma requisição"'));
  assert.ok(!zero.includes('pico de 1'));
  const some = barsSvg([{ day: '2026-12-01', requests: 3 }, { day: '2026-12-02', requests: 1200 }] as never);
  assert.match(some, /aria-label="Requisições por dia nos últimos 30 dias: 1\.203 no total, pico de 1\.200 em um dia"/);
});
