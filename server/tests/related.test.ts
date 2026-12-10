// Integração: "Mais do artista" na página da música (QA/CRESC F3.6).
// Rodar com: TEST_DATABASE_URL=postgres://notara:senha@localhost:5432/notara_test node --import tsx --test tests/related.test.ts
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) {
  test('músicas relacionadas (pulada: defina TEST_DATABASE_URL)', { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = TEST_DB;
  const { pool } = await import('../src/db/pool.ts');
  const { getArtistHighlights } = await import('../src/services/related.ts');
  const { buildApp } = await import('../src/app.ts');

  const tag = randomUUID().slice(0, 8);
  const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];
  let artistId = '';
  const albums: Record<string, string> = {};
  const songs: Record<string, string> = {};
  let server: import('node:http').Server;
  let base = '';

  before(async () => {
    artistId = (await q(`INSERT INTO artists (name, slug) VALUES ($1, $2) RETURNING id`, [`Artista ${tag}`, `artista-${tag}`])).id;
    // Álbum A (3 faixas, o da música aberta), B (2 faixas), C (1 faixa, sem letra), D (1 faixa: repete a 1ª de B).
    for (const a of ['A', 'B', 'C', 'D']) {
      albums[a] = (await q(`INSERT INTO albums (artist_id, title, slug) VALUES ($1, $2, $3) RETURNING id`, [artistId, `Disco ${a}`, `disco-${a.toLowerCase()}`])).id;
    }
    const mk = async (k: string, withLyrics: boolean) => {
      songs[k] = (await q(`INSERT INTO songs (title, slug, primary_artist_id) VALUES ($1, $2, $3) RETURNING id`, [`Música ${k}`, `musica-${k}`, artistId])).id;
      if (withLyrics) {
        await q(`INSERT INTO lyrics (song_id, has_plain, content_key, content_url) VALUES ($1, true, 'k', 'u')`, [songs[k]]);
      }
    };
    for (const k of ['a1', 'a2', 'a3', 'b1', 'b2']) await mk(k, true);
    await mk('c1', false);
    const track = (al: string, s: string, n: number) => q(`INSERT INTO album_tracks (album_id, song_id, track_number) VALUES ($1, $2, $3)`, [albums[al], songs[s], n]);
    await track('A', 'a1', 1); await track('A', 'a2', 2); await track('A', 'a3', 3);
    await track('B', 'b1', 1); await track('B', 'b2', 2);
    await track('C', 'c1', 1);
    await track('D', 'b1', 1);
    server = buildApp().listen(0);
    await new Promise<void>((r) => server.once('listening', () => r()));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  });

  after(async () => {
    server?.close();
    await pool.query('DELETE FROM artists WHERE id = $1', [artistId]);
    await pool.end();
  });

  test('1ª faixa com letra de cada outro álbum, sem o álbum aberto, sem repetir e sem música sem letra', async () => {
    const r = await getArtistHighlights(artistId, albums.A!, [songs.a1!, songs.a2!, songs.a3!]);
    assert.deepEqual(r.map((x) => x.slug), ['musica-b1']);
  });

  test('música sem álbum: mostra a abertura de todos os álbuns, maiores primeiro', async () => {
    const r = await getArtistHighlights(artistId, null, []);
    assert.deepEqual(r.map((x) => x.slug), ['musica-a1', 'musica-b1']);
  });

  test('página da música (sem letra) mostra "Mais de {artista}" com link', async () => {
    const html = await (await fetch(`${base}/musica/artista-${tag}/musica-c1`)).text();
    assert.ok(html.includes(`Mais de Artista ${tag}`));
    assert.ok(html.includes(`href="/musica/artista-${tag}/musica-a1"`));
    assert.ok(html.includes(`href="/artista/artista-${tag}"`));
  });
}
