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

test('i18n: páginas novas renderizam em todos os idiomas sem chave crua nem undefined', async () => {
  const { docsPage } = await import('../src/views/docs.ts');
  const { termsPage, privacyPage } = await import('../src/views/legal.ts');
  const { dashboardPage, keysPage, paymentsPage } = await import('../src/views/developer.ts');
  const { adminUsersPage } = await import('../src/views/admin-users.ts');
  const dash = {
    balance: 500, req24h: 0, req30d: 0, err30d: 0, spent30d: 0, avgMs30d: 0, daily: [], byEndpoint: [], byKey: [], creditsAdded: 0,
  };
  const pages: [string, () => string][] = [
    ['docs', docsPage], ['termos', termsPage], ['privacidade', privacyPage],
    ['painel', () => dashboardPage(dash, 'Ana')], ['chaves', () => keysPage([])],
    ['pagamentos', () => paymentsPage({ items: [], total: 0, page: 1, size: 10 })],
    ['admin usuários', () => adminUsersPage({ items: [], total: 0, page: 1, size: 20 }, { q: '', status: '' })],
  ];
  // Atributo data-i18n é JSON de chaves por desenho (lido pelo app.js); fora dele, nenhuma chave pode aparecer crua.
  const rawKey = /\b(?:dev|adm|docs|api|legal|flash|err|status|footer|signup|account|pg|common|notfound|admin)\.[a-zA-Z0-9.]+\b/;
  for (const locale of LOCALES) {
    runWithLocale(locale, () => {
      for (const [name, render] of pages) {
        const html = render().replace(/data-i18n="[^"]*"/, '');
        assert.doesNotMatch(html, rawKey, `${locale} ${name}: chave sem tradução`);
        assert.ok(!html.includes('undefined'), `${locale} ${name}: undefined no HTML`);
      }
    });
  }
  runWithLocale('en', () => assert.match(docsPage(), /API documentation/));
});

// ---------- Títulos da importação (QA 2026-12-06, problema 1) ----------
import { cleanSongTitle, songTitleKey, gluedNumberStem, cleanAlbumTitle, albumTitleKey, mergeSpelling, titlePenalty } from '../src/services/titles.ts';

test('título: tira lixo de arquivo, número de faixa, "Artista - " e "(Official Video)"', () => {
  assert.equal(cleanSongTitle('Dream On.mp3', 'Aerosmith'), 'Dream On');
  assert.equal(cleanSongTitle('MP3 -15 - ABBA - Super Trouper - MP3', 'ABBA'), 'Super Trouper');
  assert.equal(cleanSongTitle('Easy On Me (Official Lyric Video).mp4', 'Adele'), 'Easy On Me');
  assert.equal(cleanSongTitle('Skyfall MP4', 'Adele'), 'Skyfall');
  assert.equal(cleanSongTitle('losing my religion-8be94c41', 'R E M'), 'losing my religion');
  assert.equal(cleanSongTitle('Soldier Side-JXFtLaWXIY0', 'System of a Down'), 'Soldier Side');
  assert.equal(cleanSongTitle('01 - Legião Urbana - Tempo Perdido', 'Legião Urbana'), 'Tempo Perdido');
  assert.equal(cleanSongTitle('Video Killed the Radio Star', 'The Buggles'), 'Video Killed the Radio Star');
  assert.equal(cleanSongTitle('3 X 4', 'Engenheiros do Hawaii'), '3 X 4');   // número que é título
  assert.equal(cleanSongTitle('Acid Queen [od24H4N0w9c].webm', 'Tina Turner'), 'Acid Queen');
  assert.equal(cleanSongTitle('LOSER -JP Ver.-', 'BIGBANG'), 'LOSER -JP Ver.-');
  assert.equal(cleanSongTitle('This Is Love _2004 Remaster_', 'George Harrison'), 'This Is Love _2004 Remaster_');
  assert.equal(cleanSongTitle("- 15 - I'll Be Alright Without You", 'Journey'), "I'll Be Alright Without You");
  assert.equal(cleanSongTitle('-01 - Desecration Smile', 'Red Hot Chili Peppers'), 'Desecration Smile');
  assert.equal(cleanSongTitle('07 Tempo Perdido', 'Legião Urbana'), 'Tempo Perdido');
});

test('título: número colado só some quando a música sem número existe ("TVC15" fica)', () => {
  assert.equal(cleanSongTitle('Eu Sei10', 'Legião Urbana'), 'Eu Sei10');   // a junção é feita comparando com o grupo
  assert.equal(cleanSongTitle('TVC15', 'David Bowie'), 'TVC15');
  assert.equal(gluedNumberStem(songTitleKey('Eu Sei10', 'Legião Urbana')), 'eu sei');
  assert.equal(gluedNumberStem('1999'), null);
  const keys = new Set(['eu sei', 'eu sei10']);
  assert.ok(titlePenalty('Eu Sei10', keys, 'Legião Urbana') > titlePenalty('Eu Sei', keys, 'Legião Urbana'));
  assert.equal(titlePenalty('TVC15', new Set(['tvc15']), 'David Bowie'), 0);
});

test('título: parêntese cortado (ID3v1, 30 caracteres) tem a mesma chave da versão completa', () => {
  const a = songTitleKey('Tédio (Com Um T Bem Grande Pra', 'Legião Urbana');
  assert.equal(a, songTitleKey('Tédio (com um T bem grande pra você)', 'Legião Urbana'));
  assert.equal(a, 'tedio');
  const keys = new Set([a]);
  assert.ok(titlePenalty('Tédio (Com Um T Bem Grande Pra', keys, 'x') > titlePenalty('Tédio (com um T bem grande pra você)', keys, 'x'));
});

test('álbum: sem "Artista_" e sem "_"; acento de uma grafia com a caixa da outra', () => {
  assert.equal(cleanAlbumTitle('Legião Urbana_Que país é este', 'Legião Urbana'), 'Que país é este');
  assert.equal(cleanAlbumTitle('ACDC _ The Best Collection CD1', 'AC/DC'), 'The Best Collection CD1');
  assert.equal(cleanAlbumTitle('Eagles_Greatest_Hits_Volume_2', 'Eagles'), 'Greatest Hits Volume 2');
  assert.equal(cleanAlbumTitle('Legião Urbana', 'Legião Urbana'), 'Legião Urbana');   // álbum homônimo fica
  assert.equal(cleanAlbumTitle('Legião Urbana - Raridades', 'Legião Urbana'), 'Legião Urbana - Raridades');
  assert.equal(albumTitleKey('Que país é este'), albumTitleKey('Que Pais E Este'));
  assert.equal(mergeSpelling('Que Pais E Este', 'Que país é este'), 'Que País É Este');
  assert.equal(mergeSpelling('Dois', 'Que país é este'), null);
});
