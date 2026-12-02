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

import { pageWindow } from '../src/views/catalog.ts';

test('paginação: mostra primeira, última e vizinhas da atual, com reticências', () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(1, 3), [1, 2, 3]);
  assert.deepEqual(pageWindow(1, 50), [1, 2, null, 50]);
  assert.deepEqual(pageWindow(25, 50), [1, null, 24, 25, 26, null, 50]);
  assert.deepEqual(pageWindow(50, 50), [1, null, 49, 50]);
});

import { LOCALES, tIn, fromAcceptLanguage, runWithLocale, tn, t } from '../src/i18n/index.ts';
import { pt } from '../src/i18n/locales/pt.ts';

test('i18n: todo idioma traduz todas as chaves, com as mesmas variáveis e plural', () => {
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const l of LOCALES) {
    for (const k of Object.keys(pt) as (keyof typeof pt)[]) {
      const v = tIn(l, k);
      assert.ok(v.trim().length > 0, `${l}:${k} vazio`);
      assert.equal(vars(v), vars(pt[k]), `${l}:${k} variáveis diferentes`);
      assert.equal(v.includes('|'), pt[k].includes('|'), `${l}:${k} plural diferente`);
    }
  }
});

test('i18n: idioma do navegador, plural e fallback', () => {
  assert.equal(fromAcceptLanguage('en-US,en;q=0.9,pt;q=0.8'), 'en');
  assert.equal(fromAcceptLanguage('fr-FR,es;q=0.7'), 'es');
  assert.equal(fromAcceptLanguage('fil-PH'), 'tl');
  assert.equal(fromAcceptLanguage('ceb,en;q=0.5'), 'ceb');
  assert.equal(fromAcceptLanguage('pt;q=0.2,en;q=0.9'), 'en');
  assert.equal(fromAcceptLanguage('de-DE'), null);
  assert.equal(fromAcceptLanguage(undefined), null);
  runWithLocale('en', () => {
    assert.equal(tn('count.songs', 1), '1 song');
    assert.equal(tn('count.songs', 20), '20 songs');
    assert.equal(t('nav.search'), 'Search');
    assert.equal(t('texto livre sem chave'), 'texto livre sem chave');
  });
  runWithLocale('ceb', () => assert.equal(tn('count.songs', 3), '3 ka kanta'));
  assert.equal(t('nav.search'), 'Buscar'); // fora de requisição: português
});
