// Integração: limpeza do catálogo (services/catalog-cleanup.ts) e ingestão sem recriar duplicatas.
// Rodar com: TEST_DATABASE_URL=postgres://notara:senha@localhost:5432/notara_test npm run test:integration
// Nunca apontar para o banco de desenvolvimento ou de produção: o teste cria e apaga um artista próprio.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) {
  test('limpeza do catálogo (pulada: defina TEST_DATABASE_URL)', { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = TEST_DB;
  const { pool } = await import('../src/db/pool.ts');
  const { cleanArtistBySlug } = await import('../src/services/catalog-cleanup.ts');
  const { upsertTrack, upsertLyrics, findSongBySource } = await import('../src/services/ingest.ts');

  const tag = randomUUID().slice(0, 8);
  const slug = `legiao-teste-${tag}`;
  let artistId = '';
  const ids: Record<string, string> = {};

  const song = async (title: string, src: string, album: string, n: number, ly?: { plain: boolean; synced: boolean }) => {
    const s = (await pool.query(
      `INSERT INTO songs (title, slug, primary_artist_id, source_name, source_id, duration_seconds, created_at)
       VALUES ($1, $2, $3, 'lrclib', $4, 191, now() + ($5 || ' seconds')::interval) RETURNING id`,
      [title, `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, artistId, `${tag}-${src}`, n])).rows[0].id as string;
    await pool.query('INSERT INTO album_tracks (album_id, song_id, track_number) VALUES ($1,$2,$3)', [ids[album], s, n]);
    if (ly) await pool.query(
      `INSERT INTO lyrics (song_id, content_key, content_url, has_plain, has_synced, source_name, source_id)
       VALUES ($1, $2, 'https://x/' || $2, $3, $4, 'lrclib', $2)`, [s, `k-${tag}-${src}`, ly.plain, ly.synced]);
    ids[title] = s;
    return s;
  };

  before(async () => {
    artistId = (await pool.query(`INSERT INTO artists (name, slug) VALUES ('Legião Urbana', $1) RETURNING id`, [slug])).rows[0].id;
    for (const [t, s] of [['Que Pais E Este', 'que-pais-e-este'], ['Legião Urbana_Que país é este', 'legiao-urbana-que-pais-e-este'], ['Dois', 'dois']]) {
      ids[t] = (await pool.query('INSERT INTO albums (artist_id, title, slug) VALUES ($1,$2,$3) RETURNING id', [artistId, t, s])).rows[0].id;
    }
    await song('Eu Sei', '1', 'Que Pais E Este', 1, { plain: true, synced: false });
    await song('Faroeste Caboclo', '2', 'Que Pais E Este', 2, { plain: true, synced: true });
    await song('Tédio (com um T bem grande pra você)', '3', 'Que Pais E Este', 3);
    await song('Eu Sei10', '4', 'Que Pais E Este', 4, { plain: true, synced: true });          // letra melhor
    await song('Tédio (Com Um T Bem Grande Pra', '5', 'Que Pais E Este', 5, { plain: true, synced: true });
    await song('Angra Dos Reis', '6', 'Legião Urbana_Que país é este', 1, { plain: true, synced: true });
    await song('TVC15', '7', 'Dois', 1, { plain: true, synced: false });
    await song('Acrilic On Canvas', '8', 'Dois', 2, { plain: true, synced: false });
    await song('Tempo Perdido.mp3', '9', 'Dois', 3, { plain: true, synced: false });
  });
  after(async () => {
    await pool.query('DELETE FROM artists WHERE id = $1', [artistId]);
    await pool.end();
  });

  test('simulação não grava nada', async () => {
    const r = await cleanArtistBySlug(slug, false);
    assert.ok(r);
    assert.equal(r.songsMerged.length, 2);
    assert.equal((await pool.query('SELECT count(*)::int n FROM songs WHERE primary_artist_id = $1', [artistId])).rows[0].n, 9);
  });

  test('aplicar: junta duplicatas, move a melhor letra, limpa títulos e álbuns', async () => {
    const r = (await cleanArtistBySlug(slug, true))!;
    const songs = (await pool.query(
      `SELECT s.title, s.slug, l.has_synced, l.source_id FROM songs s LEFT JOIN lyrics l ON l.song_id = s.id
        WHERE s.primary_artist_id = $1 ORDER BY s.title`, [artistId])).rows;
    const titles = songs.map((s) => s.title as string).sort();
    assert.deepEqual(titles, ['Acrilic On Canvas', 'Angra Dos Reis', 'Eu Sei', 'Faroeste Caboclo', 'TVC15',
      'Tempo Perdido', 'Tédio (com um T bem grande pra você)'].sort());
    const euSei = songs.find((s) => s.title === 'Eu Sei');
    assert.equal(euSei.slug, 'eu-sei');
    assert.equal(euSei.has_synced, true, 'a letra sincronizada da duplicata passa para a música que fica');
    assert.equal(euSei.source_id, `k-${tag}-4`);
    assert.equal(songs.find((s) => s.title.startsWith('Tédio')).has_synced, true);
    assert.equal(songs.find((s) => s.title === 'Tempo Perdido').slug, 'tempo-perdido');

    const albums = (await pool.query('SELECT title, slug FROM albums WHERE artist_id = $1 ORDER BY slug', [artistId])).rows;
    assert.deepEqual(albums, [{ title: 'Dois', slug: 'dois' }, { title: 'Que País É Este', slug: 'que-pais-e-este' }]);
    const tracks = (await pool.query(
      `SELECT t.track_number, s.title FROM album_tracks t JOIN songs s ON s.id = t.song_id JOIN albums a ON a.id = t.album_id
        WHERE a.artist_id = $1 AND a.slug = 'que-pais-e-este' ORDER BY t.track_number`, [artistId])).rows;
    assert.deepEqual(tracks.map((t) => t.track_number), [1, 2, 3, 4], 'faixas renumeradas sem buraco');
    assert.ok(tracks.some((t) => t.title === 'Angra Dos Reis'), 'faixas do álbum "Artista_Título" vieram junto');
    assert.equal(r.albumsMerged.length, 1);

    const again = (await cleanArtistBySlug(slug, true))!;
    assert.equal(again.songsMerged.length + again.songsRetitled.length + again.albumsMerged.length + again.albumsRetitled.length, 0, 'idempotente');
  });

  test('ingestão: reenviar a duplicata ("Eu Sei10") não recria a música nem a faixa', async () => {
    const r = await upsertTrack(slug, 'dois', { title: 'Eu Sei10', source: { name: 'lrclib', id: `${tag}-novo` } });
    assert.equal(r.id, ids['Eu Sei']);
    assert.equal(r.merged, true);
    const n = (await pool.query('SELECT count(*)::int n FROM album_tracks WHERE song_id = $1', [r.id])).rows[0].n;
    assert.equal(n, 1);
    const novo = await upsertTrack(slug, 'dois', { title: 'Há Tempos.mp3', source: { name: 'lrclib', id: `${tag}-ht` } });
    assert.equal(novo.merged, false);
    assert.equal((await pool.query('SELECT title, title_key FROM songs WHERE id = $1', [novo.id])).rows[0].title, 'Há Tempos');
  });

  test('troca de letra (F1.7): acha pela fonte e recusa letra que já mudou ou que perderia a LRC', async () => {
    const s = await findSongBySource('lrclib', `${tag}-1`);   // "Eu Sei" (ficou com a letra sincronizada da duplicata)
    assert.ok(s);
    assert.equal(s.lyricsSourceId, `k-${tag}-4`);
    assert.equal(s.hasSynced, true);
    await assert.rejects(upsertLyrics(s.id, { synced: '[00:01.00] x', sourceName: 'lrclib', sourceId: 'novo', replace: true, expectSourceId: 'outra' }),
      /mudou desde a análise/);
    await assert.rejects(upsertLyrics(s.id, { plain: 'só texto', sourceName: 'lrclib', sourceId: 'novo', replace: true, expectSourceId: `k-${tag}-4` }),
      /perder a letra sincronizada/);
    await assert.rejects(upsertLyrics(s.id, { synced: '[00:01.00] x', replace: true, expectSourceId: `k-${tag}-4` }), /sourceId/);
    assert.equal(await findSongBySource('lrclib', 'nao-existe'), null);
  });
}
