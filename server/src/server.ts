import express from 'express';
import multer from 'multer';
import { join } from 'node:path';
import { pool } from './db/pool.ts';
import { ensureAdminUser, authenticateAdmin } from './services/auth.ts';
import {
  createArtist, getArtistBySlug, listArtists, getDiscography, getArtistPhoto,
  ValidationError, ConflictError, PHOTO_MAX_BYTES,
} from './services/artists.ts';
import { getSongLyrics, plainTextOf, lrcTextOf, downloadName } from './services/lyrics.ts';
import { artistPage, songPage, homePage, searchPage } from './views/catalog.ts';
import { adminPage } from './views/admin.ts';
import { notFound, page } from './views/layout.ts';

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.static(join(import.meta.dirname, '..', 'public'), { maxAge: '1h' }));

const wrap = (fn: express.RequestHandler): express.RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
const SHOW_DRAFT = () => process.env.SHOW_DRAFT === 'true';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function search(q: string) {
  const p = [`%${q.trim().toLowerCase()}%`];
  const N = (c: string) => `immutable_unaccent(lower(${c}))`;
  const [artists, albums, songs] = await Promise.all([
    pool.query(`SELECT name, slug FROM artists WHERE ${N('name')} LIKE immutable_unaccent($1) ORDER BY name LIMIT 20`, p),
    pool.query(`SELECT al.title, al.slug, ar.name artist, ar.slug artist_slug FROM albums al JOIN artists ar ON ar.id=al.artist_id
                WHERE ${N('al.title')} LIKE immutable_unaccent($1) ORDER BY al.title LIMIT 20`, p),
    pool.query(`SELECT s.title, s.slug, ar.name artist, ar.slug artist_slug FROM songs s JOIN artists ar ON ar.id=s.primary_artist_id
                WHERE ${N('s.title')} LIKE immutable_unaccent($1) ORDER BY s.title LIMIT 30`, p),
  ]);
  return { artists: artists.rows, albums: albums.rows, songs: songs.rows };
}

// ---------- Público ----------
app.get('/', wrap(async (_req, res) => res.send(homePage(await listArtists()))));

app.get('/busca', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.send(searchPage(q, q.length >= 2 ? await search(q) : { artists: [], albums: [], songs: [] }));
}));

app.get('/artista/:slug', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.slug));
  if (!a) return res.status(404).send(notFound('Artista'));
  res.send(artistPage(a, await getDiscography(a.id)));
}));

app.get('/album/:artist/:album', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.artist));
  if (!a) return res.status(404).send(notFound('Álbum'));
  const al = (await getDiscography(a.id)).find((x) => x.slug === req.params.album);
  if (!al) return res.status(404).send(notFound('Álbum'));
  res.send(artistPage(a, [al]));
}));

app.get('/musica/:artist/:song', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT s.id, s.title, s.slug, ar.name artist_name, ar.slug artist_slug FROM songs s
       JOIN artists ar ON ar.id = s.primary_artist_id WHERE ar.slug = $1 AND s.slug = $2`,
    [req.params.artist, req.params.song],
  );
  const s = r.rows[0];
  if (!s) return res.status(404).send(notFound('Música'));
  const alb = (await pool.query(
    'SELECT al.title, al.slug FROM album_tracks at JOIN albums al ON al.id = at.album_id WHERE at.song_id = $1 LIMIT 1', [s.id])).rows[0];
  const ly = await getSongLyrics(s.id);
  res.send(songPage(s.artist_slug, s.artist_name, { id: s.id, title: s.title, slug: s.slug }, alb ?? null, ly?.content ?? null));
}));

// Foto: proxy (bucket privado). Cache curto e imutável: o nome do objeto é o sha256.
app.get('/media/artistas/:slug/foto', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.slug));
  if (!a?.image_key || !a.image_mime) return res.status(404).end();
  res.type(a.image_mime).set('Cache-Control', 'public, max-age=86400').send(await getArtistPhoto(a.image_key));
}));

// Letra para o painel (JSON), mesmo gate de rascunho da página.
app.get('/api/v1/songs/:id/lyrics', wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const ly = await getSongLyrics(req.params.id);
  if (!ly) return res.status(404).json({ error: 'letra indisponível' });
  res.set('Cache-Control', 'private, max-age=300').json({
    songId: ly.songId, plain: plainTextOf(ly.content), synced: lrcTextOf(ly.content),
  });
}));

// Download: .txt (texto) ou .lrc (sincronizada). Quando não há LRC, responde 404 em vez de inventar tempos.
app.get(/^\/download\/letra\/([0-9a-f-]{36})\.(txt|lrc)$/i, wrap(async (req, res) => {
  const id = req.params[0]!;
  const ext = req.params[1]!.toLowerCase() as 'txt' | 'lrc';
  if (!UUID.test(id)) return res.status(400).end();
  const ly = await getSongLyrics(id);
  if (!ly) return res.status(404).end();
  const text = ext === 'lrc' ? lrcTextOf(ly.content) : plainTextOf(ly.content);
  if (!text) return res.status(404).type('text').send('Esta letra não tem versão ' + ext.toUpperCase() + '.');
  res.attachment(downloadName(ly.artistName, ly.songTitle, ext));
  res.set('Content-Type', 'text/plain; charset=utf-8').send(text + '\n');
}));

app.get('/health', wrap(async (_req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

app.get('/api/v1/search', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.json(q.length >= 2 ? await search(q) : { artists: [], albums: [], songs: [] });
}));

// ---------- Admin (Basic Auth com o usuário admin do banco) ----------
function requireAdmin(): express.RequestHandler {
  return wrap(async (req, res, next) => {
    const h = req.headers.authorization ?? '';
    const [scheme, b64] = h.split(' ');
    if (scheme === 'Basic' && b64) {
      const decoded = Buffer.from(b64, 'base64').toString('utf8');
      const i = decoded.indexOf(':');
      const ok = i > 0 && await authenticateAdmin(decoded.slice(0, i), decoded.slice(i + 1));
      if (ok) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="Notara admin", charset="UTF-8"').status(401).send(page('Acesso restrito', '<section class="empty"><h1>Acesso restrito</h1><p>Entre com o e-mail e a senha de administrador.</p></section>'));
  });
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

app.get('/admin', requireAdmin(), wrap(async (req, res) => {
  const flash = req.query.ok ? { type: 'ok' as const, text: `Artista “${String(req.query.ok)}” cadastrado.` }
    : req.query.erro ? { type: 'erro' as const, text: String(req.query.erro) } : undefined;
  res.send(adminPage(await listArtists(), flash));
}));

app.post('/admin/artistas', requireAdmin(), upload.single('foto'), wrap(async (req, res) => {
  const body = req.body as Record<string, string | undefined>;
  try {
    const r = await createArtist({
      name: body.name ?? '',
      bio: body.bio ?? null,
      countryCode: body.country_code ?? null,
      photo: req.file ? { buffer: req.file.buffer } : null,
    });
    return res.redirect(303, `/admin?ok=${encodeURIComponent(r.slug)}`);
  } catch (e) {
    if (e instanceof ValidationError || e instanceof ConflictError) {
      return res.redirect(303, `/admin?erro=${encodeURIComponent(e.message)}`);
    }
    throw e;
  }
}));

// Multer: erro de tamanho/arquivo vira resposta amigável.
app.use((err: Error & { code?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.redirect(303, `/admin?erro=${encodeURIComponent('Foto acima de 5 MB.')}`);
  next(err);
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[erro]', err.name); // sem stack/detalhes ao cliente
  res.status(500).send(page('Erro', '<section class="empty"><h1>Erro interno</h1><p><a href="/">Voltar ao início</a></p></section>'));
});

// ---------- Boot ----------
const port = Number(process.env.PORT ?? 3000);
await ensureAdminUser();
app.listen(port, () => console.log(`Notara em http://localhost:${port}`));
