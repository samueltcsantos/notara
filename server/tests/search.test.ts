// Integração da busca (precisa de TEST_DATABASE_URL apontando para um banco descartável já migrado).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'defina TEST_DATABASE_URL';
if (url) process.env.DATABASE_URL = url;
const { pool } = await import('../src/db/pool.ts');
const { searchCatalog } = await import('../src/services/search.ts');
const { listArtistsPage } = await import('../src/services/artists.ts');

const ids: string[] = [];
async function artist(name: string, slug: string, songs: string[]) {
  const id = (await pool.query('INSERT INTO artists (name, slug) VALUES ($1, $2) RETURNING id', [name, slug])).rows[0].id as string;
  ids.push(id);
  for (const [i, s] of songs.entries()) await pool.query('INSERT INTO songs (title, slug, primary_artist_id) VALUES ($1, $2, $3)', [s, `${slug}-${i}`, id]);
}

before(async () => {
  if (skip) return;
  await artist('Wvk Legião Fictícia', 'zqx-legiao', ['Tempo Zqxperdido', 'Outro Zqxtempo', 'Zqxtempo']);
  await artist('Zqx Capital', 'zqx-capital', ['Tempo Zqxperdido']);
  await artist('The Zqxbeats', 'zqx-beats', []);
});
after(async () => { if (!skip) await pool.query('DELETE FROM artists WHERE id = ANY($1::uuid[])', [ids]); await pool.end(); });

test('artista e título juntos, sem acento e em qualquer ordem', { skip }, async () => {
  for (const q of ['wvk legiao ficticia tempo zqxperdido', 'ZQXPERDIDO legião']) {
    const r = await searchCatalog(q);
    assert.deepEqual(r.songs.map((s) => s.artist_slug), ['zqx-legiao'], q);
  }
  assert.ok((await searchCatalog('wvk legiao ficticia tempo zqxperdido')).artists.some((a) => a.slug === 'zqx-legiao'));
});

test('título igual à busca vem primeiro; nome só do artista não despeja todas as músicas', { skip }, async () => {
  const r = await searchCatalog('zqxtempo');
  assert.deepEqual(r.songs.map((s) => s.title), ['Zqxtempo', 'Outro Zqxtempo']);
  assert.equal(r.totals.songs, 2);
  const a = await searchCatalog('wvk legiao ficticia');
  assert.equal(a.songs.length, 0);
  assert.equal(a.artists.length, 1);
});

test('erro de digitação sugere parecidos; curinga e pontuação não quebram', { skip }, async () => {
  const r = await searchCatalog('tenpo zqxperdidu');
  assert.equal(r.songs.length, 0);
  assert.ok(r.suggestions.songs.some((s) => s.title === 'Tempo Zqxperdido'));
  assert.equal((await searchCatalog('%%%')).totals.songs, 0);
});

test('lista: "The X" fica na letra X e as iniciais trazem a quantidade', { skip }, async () => {
  const p = await listArtistsPage({ letra: 'Z', pais: null, page: 1 });
  assert.ok(p.items.some((a) => a.slug === 'zqx-beats'));
  assert.ok(p.letters.find((x) => x.l === 'Z')!.n >= 2);
});
