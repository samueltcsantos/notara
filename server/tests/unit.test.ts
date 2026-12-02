import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/services/auth.ts';
import { sniffImage } from '../src/services/artists.ts';
import { plainTextOf, lrcTextOf } from '../src/services/lyrics.ts';

test('senha: hash scrypt verifica a senha certa e recusa a errada', async () => {
  const h = await hashPassword('senha-de-teste-123');
  assert.match(h, /^scrypt\$16384\$8\$1\$/);
  assert.ok(!h.includes('R00T'));
  assert.equal(await verifyPassword('senha-de-teste-123', h), true);
  assert.equal(await verifyPassword('errada', h), false);
  assert.equal(await verifyPassword('x', 'lixo'), false);
});

test('upload: detecta tipo pelos bytes, não pelo nome', () => {
  assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).mime, 'image/jpeg');
  assert.equal(sniffImage(Buffer.from('89504e470d0a1a0a', 'hex')).mime, 'image/png');
  assert.equal(sniffImage(Buffer.from('RIFF0000WEBP', 'ascii')).mime, 'image/webp');
  assert.equal(sniffImage(Buffer.from('<html>x</html>')), null);
});

test('letra: texto sem tempos e LRC sincronizado', () => {
  const c = { plain: null, synced: '[00:01.00] Olá\n[00:03.50] mundo' };
  assert.equal(plainTextOf(c), 'Olá\nmundo');
  assert.equal(lrcTextOf(c), '[00:01.00] Olá\n[00:03.50] mundo');
  assert.equal(lrcTextOf({ plain: 'só texto', synced: null }), null);
  assert.equal(plainTextOf({ plain: 'a', synced: '[00:01] b' }), 'a');
});
