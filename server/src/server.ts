import express from 'express';
import { join } from 'node:path';
import { pool } from './db/pool.ts';
import { esc, fmtDur, page } from './views/layout.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.static(join(import.meta.dirname, '..', 'public')));
const SHOW_DRAFT = process.env.SHOW_DRAFT === 'true';
const wrap = (fn: express.RequestHandler): express.RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
const notFound = (res: express.Response) => res.status(404).send(page('Não encontrado', '<h1>Não encontrado</h1>'));
const NORM = (c: string) => `immutable_unaccent(lower(${c}))`;

async function search(q: string) {
  const p = [`%${q.trim().toLowerCase()}%`];
  const [artists, albums, songs] = await Promise.all([
    pool.query(`SELECT name, slug FROM artists WHERE ${NORM('name')} LIKE immutable_unaccent($1) ORDER BY name LIMIT 20`, p),
    pool.query(`SELECT al.title, al.slug, ar.name artist, ar.slug artist_slug FROM albums al JOIN artists ar ON ar.id=al.artist_id
                WHERE ${NORM('al.title')} LIKE immutable_unaccent($1) ORDER BY al.title LIMIT 20`, p),
    pool.query(`SELECT s.title, s.slug, ar.name artist, ar.slug artist_slug FROM songs s JOIN artists ar ON ar.id=s.primary_artist_id
                WHERE ${NORM('s.title')} LIKE immutable_unaccent($1) ORDER BY s.title LIMIT 30`, p),
  ]);
  return { artists: artists.rows, albums: albums.rows, songs: songs.rows };
}

app.get('/', wrap(async (_req, res) => {
  const r = await pool.query(`SELECT ar.name, ar.slug, count(DISTINCT s.id)::int songs FROM artists ar
    LEFT JOIN songs s ON s.primary_artist_id = ar.id GROUP BY ar.id ORDER BY ar.name`);
  const items = r.rows.map((a) => `<li><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a> <small>${a.songs} músicas</small></li>`).join('');
  res.send(page('Letras de músicas', `<h1>Artistas</h1><ul class="grid">${items}</ul>`));
}));

app.get('/busca', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  let body = '<h1>Busca</h1>';
  if (q.length >= 2) {
    const r = await search(q);
    const sec = (t: string, li: string[]) => (li.length ? `<h2>${t}</h2><ul class="list">${li.join('')}</ul>` : '');
    body += sec('Artistas', r.artists.map((a) => `<li><a href="/artista/${esc(a.slug)}">${esc(a.name)}</a></li>`));
    body += sec('Álbuns', r.albums.map((a) => `<li><a href="/album/${esc(a.artist_slug)}/${esc(a.slug)}">${esc(a.title)}</a> <small>${esc(a.artist)}</small></li>`));
    body += sec('Músicas', r.songs.map((s) => `<li><a href="/musica/${esc(s.artist_slug)}/${esc(s.slug)}">${esc(s.title)}</a> <small>${esc(s.artist)}</small></li>`));
    if (!r.artists.length && !r.albums.length && !r.songs.length) body += '<p>Nada encontrado.</p>';
  } else body += '<p>Digite ao menos 2 letras.</p>';
  res.send(page('Busca', body, q));
}));

app.get('/artista/:slug', wrap(async (req, res) => {
  const a = (await pool.query('SELECT id, name FROM artists WHERE slug=$1', [req.params.slug])).rows[0];
  if (!a) return notFound(res);
  const t = await pool.query(`SELECT al.id album_id, al.title album, al.slug album_slug, s.title, s.slug, s.duration_seconds, at.track_number
    FROM albums al JOIN album_tracks at ON at.album_id=al.id JOIN songs s ON s.id=at.song_id
    WHERE al.artist_id=$1 ORDER BY al.title, at.disc_number, at.track_number`, [a.id]);
  const byAlbum = new Map<string, { title: string; slug: string; tracks: typeof t.rows }>();
  for (const r of t.rows) {
    if (!byAlbum.has(r.album_id)) byAlbum.set(r.album_id, { title: r.album, slug: r.album_slug, tracks: [] });
    byAlbum.get(r.album_id)!.tracks.push(r);
  }
  const body = `<h1>${esc(a.name)}</h1>` + [...byAlbum.values()].map((al) =>
    `<section><h2><a href="/album/${esc(req.params.slug)}/${esc(al.slug)}">${esc(al.title)}</a></h2><ol class="tracks">` +
    al.tracks.map((s) => `<li><a href="/musica/${esc(req.params.slug)}/${esc(s.slug)}">${esc(s.title)}</a><small>${fmtDur(s.duration_seconds)}</small></li>`).join('') +
    '</ol></section>').join('');
  res.send(page(a.name, body));
}));

app.get('/album/:artist/:album', wrap(async (req, res) => {
  const al = (await pool.query(`SELECT al.id, al.title, ar.name artist FROM albums al JOIN artists ar ON ar.id=al.artist_id
    WHERE ar.slug=$1 AND al.slug=$2`, [req.params.artist, req.params.album])).rows[0];
  if (!al) return notFound(res);
  const t = await pool.query(`SELECT s.title, s.slug, s.duration_seconds, at.track_number FROM album_tracks at
    JOIN songs s ON s.id=at.song_id WHERE at.album_id=$1 ORDER BY at.disc_number, at.track_number`, [al.id]);
  res.send(page(al.title, `<h1>${esc(al.title)}</h1><p><a href="/artista/${esc(req.params.artist)}">${esc(al.artist)}</a></p><ol class="tracks">` +
    t.rows.map((s) => `<li><a href="/musica/${esc(req.params.artist)}/${esc(s.slug)}">${esc(s.title)}</a><small>${fmtDur(s.duration_seconds)}</small></li>`).join('') + '</ol>'));
}));

app.get('/musica/:artist/:song', wrap(async (req, res) => {
  const s = (await pool.query(`SELECT s.id, s.title, ar.name artist FROM songs s JOIN artists ar ON ar.id=s.primary_artist_id
    WHERE ar.slug=$1 AND s.slug=$2`, [req.params.artist, req.params.song])).rows[0];
  if (!s) return notFound(res);
  const alb = (await pool.query('SELECT al.title, al.slug FROM album_tracks at JOIN albums al ON al.id=at.album_id WHERE at.song_id=$1 LIMIT 1', [s.id])).rows[0];
  const ly = (await pool.query(`SELECT plain_text, synced_text FROM lyrics WHERE song_id=$1 ${SHOW_DRAFT ? '' : "AND editorial_status='published'"}
    ORDER BY version_number DESC LIMIT 1`, [s.id])).rows[0];
  let text = ly?.plain_text as string | undefined;
  if (!text && ly?.synced_text) text = String(ly.synced_text).replace(/^\[[^\]]*\]\s?/gm, '');
  const body = `<h1>${esc(s.title)}</h1><p><a href="/artista/${esc(req.params.artist)}">${esc(s.artist)}</a>` +
    (alb ? ` · <a href="/album/${esc(req.params.artist)}/${esc(alb.slug)}">${esc(alb.title)}</a>` : '') + '</p>' +
    (text ? `<pre class="lyrics">${esc(text)}</pre>` : '<p>Letra ainda não disponível.</p>');
  res.send(page(`${s.title} — ${s.artist}`, body));
}));

app.get('/api/v1/search', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.json(q.length >= 2 ? await search(q) : { artists: [], albums: [], songs: [] });
}));
app.get('/health', wrap(async (_req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err); res.status(500).send(page('Erro', '<h1>Erro interno</h1>'));
});
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`Notara em http://localhost:${port}`));
