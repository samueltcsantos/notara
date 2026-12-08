// Integração: completar álbuns ligando músicas existentes a álbuns existentes (F3.4, services/album-links.ts).
// Rodar com: TEST_DATABASE_URL=postgres://notara:senha@localhost:5432/notara_test npm run test:integration
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) {
  test('completar álbuns (pulada: defina TEST_DATABASE_URL)', { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = TEST_DB;
  const { pool } = await import('../src/db/pool.ts');
  const { linkSongsToAlbums } = await import('../src/services/album-links.ts');

  const tag = randomUUID().slice(0, 8);
  const slug = `legiao-links-${tag}`;
  let artistId = '';
  const al: Record<string, string> = {};
  const sg: Record<string, string> = {};
  const tracks = async (album: string) => (await pool.query(
    `SELECT s.title, at.track_number FROM album_tracks at JOIN songs s ON s.id = at.song_id WHERE at.album_id = $1 ORDER BY at.track_number`,
    [al[album]])).rows.map((r) => `${r.track_number}:${r.title}`);

  before(async () => {
    artistId = (await pool.query(`INSERT INTO artists (name, slug) VALUES ('Legião Urbana', $1) RETURNING id`, [slug])).rows[0].id;
    for (const [t, s] of [['Dois', 'dois'], ['Acústico MTV', 'acustico-mtv'], ['As Quatro Estações', 'as-quatro-estacoes']]) {
      al[t] = (await pool.query('INSERT INTO albums (artist_id, title, slug) VALUES ($1,$2,$3) RETURNING id', [artistId, t, s])).rows[0].id;
    }
    const song = async (title: string, album: string, n: number, key: string | null) => {
      sg[title] = (await pool.query(
        `INSERT INTO songs (title, slug, primary_artist_id, title_key) VALUES ($1, $2, $3, $4) RETURNING id`,
        [title, title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-'), artistId, key])).rows[0].id;
      await pool.query('INSERT INTO album_tracks (album_id, song_id, track_number) VALUES ($1,$2,$3)', [al[album], sg[title], n]);
    };
    await song('Índios', 'Dois', 1, 'indios');
    await song('Eduardo e Mônica', 'Dois', 2, null);          // sem title_key (antes da migration 007): chave calculada
    await song('Pais e Filhos', 'As Quatro Estações', 1, 'pais e filhos');
    await song('Headon', 'Acústico MTV', 1, 'headon');
  });

  after(async () => {
    await pool.query('DELETE FROM artists WHERE id = $1', [artistId]);
    await pool.end();
  });

  const links = [
    { album: 'Acústico MTV', title: 'Pais e Filhos (Acústico MTV)' },  // marca de versão no título
    { album: 'Acustico MTV', title: '07 - Índios' },                   // grafia do álbum e número de faixa
    { album: 'Acústico MTV', title: 'Eduardo e Mônica' },
    { album: 'Acústico MTV', title: 'Headon' },                         // já está no álbum
    { album: 'Dois', title: 'Índios' },                                 // já está no álbum
    { album: 'Ao Vivo no Rock in Rio', title: 'Índios' },               // álbum não existe: não cria
    { album: 'Acústico MTV', title: 'Vento no Litoral' },               // música não existe: não cria
  ];

  test('simulação não grava e conta o que faria', async () => {
    const r = await linkSongsToAlbums(slug, links, true);
    assert.deepEqual({ linked: r.linked, already: r.already, noAlbum: r.noAlbum, noSong: r.noSong }, { linked: 3, already: 2, noAlbum: 1, noSong: 1 });
    assert.deepEqual(r.missing.map((m) => m.reason).sort(), ['noAlbum', 'noSong']);
    assert.deepEqual(await tracks('Acústico MTV'), ['1:Headon']);
    const albums = (await pool.query('SELECT count(*)::int n FROM albums WHERE artist_id = $1', [artistId])).rows[0].n;
    const songs = (await pool.query('SELECT count(*)::int n FROM songs WHERE primary_artist_id = $1', [artistId])).rows[0].n;
    assert.deepEqual([albums, songs], [3, 4]);
  });

  test('aplicar liga no fim do álbum, na ordem recebida, e a música continua no álbum original', async () => {
    const r = await linkSongsToAlbums(slug, links, false);
    assert.equal(r.linked, 3);
    assert.deepEqual(await tracks('Acústico MTV'), ['1:Headon', '2:Pais e Filhos', '3:Índios', '4:Eduardo e Mônica']);
    assert.deepEqual(await tracks('Dois'), ['1:Índios', '2:Eduardo e Mônica']);
    assert.deepEqual([(await pool.query('SELECT count(*)::int n FROM albums WHERE artist_id = $1', [artistId])).rows[0].n], [3]);
  });

  test('reexecutar não duplica', async () => {
    const r = await linkSongsToAlbums(slug, links, false);
    assert.deepEqual([r.linked, r.already], [0, 5]);
    assert.equal((await tracks('Acústico MTV')).length, 4);
  });

  test('validação: artista inexistente e lista vazia', async () => {
    await assert.rejects(linkSongsToAlbums(`nao-existe-${tag}`, links, true), /Artista não encontrado/);
    await assert.rejects(linkSongsToAlbums(slug, [], true));
  });
}
