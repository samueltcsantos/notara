import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainTextOf, lrcTextOf, lrcDisplayOf } from '../src/services/lyrics.ts';

test('letra: linha LRC só com tempo some da leitura, mas fica no .lrc (marca fim de trecho)', () => {
  const c = { plain: null, synced: '[01:30.10] Temos todo o tempo do mundo\n[01:33.67]\n[01:40.00] Todos os dias\n[01:41.00][01:50.00] refrão' };
  assert.equal(lrcDisplayOf(c), '[01:30.10] Temos todo o tempo do mundo\n[01:40.00] Todos os dias\n[01:41.00][01:50.00] refrão');
  assert.ok(lrcTextOf(c)!.includes('[01:33.67]'));
  assert.equal(lrcDisplayOf({ plain: 'só texto', synced: null }), null);
});
