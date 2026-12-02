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

import { validateSignup, SignupError } from '../src/services/auth.ts';
import { fillNav } from '../src/views/layout.ts';
import { firstLetter } from '../src/views/catalog.ts';

test('cadastro: valida nome, e-mail, tamanho e confirmação da senha', () => {
  const ok = validateSignup({ name: '  Ana ', email: ' Ana@Ex.com ', password: '12345678', confirm: '12345678' });
  assert.deepEqual(ok, { name: 'Ana', email: 'ana@ex.com', password: '12345678' });
  const bad = (o: Partial<{ name: string; email: string; password: string; confirm: string }>) =>
    assert.throws(() => validateSignup({ name: 'Ana', email: 'a@b.com', password: '12345678', confirm: '12345678', ...o }), SignupError);
  bad({ name: 'A' });
  bad({ email: 'sem-arroba' });
  bad({ password: '1234567', confirm: '1234567' });
  bad({ confirm: '87654321' });
});

test('layout: trecho de admin só aparece para administrador', () => {
  const html = '<!--NAV--><!--ACCT:conta--><!--ADMINONLY--><a>Editar</a><!--/ADMINONLY-->';
  assert.ok(!fillNav(html, null).includes('Editar'));
  assert.ok(!fillNav(html, { name: 'u', isAdmin: false }).includes('Editar'));
  assert.ok(fillNav(html, { name: 'a', isAdmin: true }).includes('Editar'));
  assert.ok(fillNav(html, null).includes('href="/entrar"'));
  assert.ok(fillNav(html, { name: 'u', isAdmin: false }).includes('href="/conta" aria-current="page"'));
});

test('artistas: inicial ignora artigo e acento', () => {
  assert.equal(firstLetter('The Beatles'), 'B');
  assert.equal(firstLetter('Os Paralamas do Sucesso'), 'P');
  assert.equal(firstLetter('Élis Regina'), 'E');
  assert.equal(firstLetter('2Pac'), '#');
});
