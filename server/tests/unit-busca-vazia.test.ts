import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- Busca: estado vazio, nada encontrado e resultados cortados ----------
import { searchPage } from '../src/views/catalog.ts';
import { emptySearch, searchTokens } from '../src/services/search.ts';

const song = { title: 'Tempo Perdido', slug: 'tempo-perdido', artist: 'Legião Urbana', artist_slug: 'legiao-urbana' };

test('busca vazia mostra dicas e exemplos clicáveis; com resultados, não', () => {
  const empty = searchPage('', emptySearch());
  assert.ok(empty.includes('Dicas de busca'));
  assert.ok(empty.includes('href="/busca?q=Legi%C3%A3o%20Urbana"'));
  const short = searchPage('a', emptySearch());
  assert.ok(short.includes('ao menos 2 letras') && short.includes('Dicas de busca'));
  const full = searchPage('queen', { ...emptySearch(), artists: [{ name: 'Queen', slug: 'queen', songs: 3, has_photo: false, photo_v: null }], totals: { artists: 1, albums: 0, songs: 0 } });
  assert.ok(!full.includes('Dicas de busca') && full.includes('href="/artista/queen"'));
});

test('resultado cortado diz o total e oferece mostrar mais; já expandido, sugere refinar', () => {
  const r = { ...emptySearch(), songs: [song], totals: { artists: 0, albums: 0, songs: 412 } };
  const html = searchPage('tempo', r);
  assert.ok(html.includes('1 de 412') && html.includes('href="/busca?q=tempo&amp;tudo=1"'));
  assert.ok(!searchPage('tempo', r, true).includes('tudo=1'));
});

test('nada encontrado sugere nomes parecidos', () => {
  const html = searchPage('tenpo perdido', { ...emptySearch(), suggestions: { artists: [], songs: [song] } });
  assert.ok(html.includes('Nada encontrado') && html.includes('Nomes parecidos') && html.includes('/musica/legiao-urbana/tempo-perdido'));
});

test('palavras da busca: sem pontuação, sem repetição, no máximo 8, sem curinga de LIKE', () => {
  assert.deepEqual(searchTokens('  Legião Urbana — "Tempo Perdido"! '), ['legião', 'urbana', 'tempo', 'perdido']);
  assert.deepEqual(searchTokens('100%_AC/DC ac'), ['100', 'ac', 'dc']);
  assert.deepEqual(searchTokens('???'), []);
  assert.equal(searchTokens('a b c d e f g h i j').length, 8);
});
