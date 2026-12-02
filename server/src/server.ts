import express from 'express';
import multer from 'multer';
import { join } from 'node:path';
import { pool } from './db/pool.ts';
import { ensureAdminUser, registerUser, SignupError } from './services/auth.ts';
import {
  SESSION_COOKIE, SESSION_TTL_MS, checkCredentials, createSession, getSessionUser, destroySession,
  loginBlocked, recordLoginFailure, purgeExpiredSessions,
} from './services/sessions.ts';
import {
  createArtist, updateArtist, getArtistBySlug, listArtists, getDiscography, getArtistPhoto,
  ValidationError, ConflictError, PHOTO_MAX_BYTES,
} from './services/artists.ts';
import { getSongLyrics, plainTextOf, lrcTextOf, downloadName } from './services/lyrics.ts';
import { artistPage, albumPage, artistsPage, songPage, homePage, searchPage } from './views/catalog.ts';
import { adminPage, editArtistPage } from './views/admin.ts';
import { notFound, page, fillNav } from './views/layout.ts';
import { loginPage, signupPage, accountPage, forbiddenPage } from './views/auth.ts';
import { ingestRouter } from './routes/ingestApi.ts';

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use('/api/v1/ingest', ingestRouter());
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.static(join(import.meta.dirname, '..', 'public'), { maxAge: '1h' }));

// Usuário da sessão (cookie HttpOnly). Falha de banco aqui vira "sem sessão", não derruba a página.
function cookieOf(req: express.Request, name: string): string | undefined {
  const raw = req.headers.cookie ?? '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}
app.use((req, res, next) => {
  const token = cookieOf(req, SESSION_COOKIE);
  if (!token) { res.locals.user = null; return next(); }
  getSessionUser(token)
    .then((u) => {
      res.locals.user = u ? { name: u.name, email: u.email, isAdmin: u.roles.includes('admin') } : null;
      next();
    })
    .catch(() => { res.locals.user = null; next(); });
});

// Preenche o cabeçalho conforme a sessão (o marcador <!--NAV--> fica no layout).
app.use((_req, res, next) => {
  const send = res.send.bind(res) as (b?: unknown) => express.Response;
  res.send = ((body?: unknown) => {
    if (typeof body === 'string' && body.includes('<!--NAV-->')) {
      body = fillNav(body, res.locals.user);
      res.set('Cache-Control', 'private, no-store'); // HTML depende da sessão
    }
    return send(body);
  }) as typeof res.send;
  next();
});

// CSRF: em POST, a origem (se enviada) precisa ser o próprio host. Somado ao SameSite=Lax do cookie.
app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const origin = req.headers.origin;
  if (origin && req.headers.host && new URL(origin).host !== req.headers.host) {
    return res.status(403).send(page('Recusado', '<section class="empty"><h1>Requisição recusada</h1></section>'));
  }
  next();
});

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

app.get('/artistas', wrap(async (req, res) => {
  const letra = typeof req.query.letra === 'string' && /^[A-Z#]$/.test(req.query.letra) ? req.query.letra : null;
  const pais = req.query.pais === 'BR' || req.query.pais === 'INT' ? req.query.pais : null;
  res.send(artistsPage(await listArtists(), { letra, pais }));
}));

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
  res.send(albumPage(a, al));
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
    'SELECT al.id, al.title, al.slug FROM album_tracks at JOIN albums al ON al.id = at.album_id WHERE at.song_id = $1 LIMIT 1', [s.id])).rows[0];
  if (alb) {
    alb.tracks = (await pool.query(
      `SELECT s.title, s.slug, at.track_number FROM album_tracks at JOIN songs s ON s.id = at.song_id
        WHERE at.album_id = $1 ORDER BY at.disc_number, at.track_number`, [alb.id])).rows;
  }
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

// ---------- Login / sessão ----------
const isHttps = (req: express.Request) => process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
const safeNext = (n: unknown): string => {
  const v = typeof n === 'string' ? n : '';
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/conta';
};

app.get('/entrar', (req, res) => {
  if (res.locals.user) return res.redirect(303, safeNext(req.query.next));
  res.send(loginPage({ next: safeNext(req.query.next) }));
});

function startSession(req: express.Request, res: express.Response, token: string) {
  const secure = isHttps(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
}

// Cadastro público: cria usuário comum (nunca admin) e já entra na conta.
app.get('/cadastrar', (req, res) => {
  if (res.locals.user) return res.redirect(303, '/conta');
  res.send(signupPage({ next: safeNext(req.query.next) }));
});

app.post('/cadastrar', wrap(async (req, res) => {
  const name = String(req.body.name ?? '').slice(0, 200);
  const email = String(req.body.email ?? '').trim().slice(0, 200);
  const next = safeNext(req.body.next);
  const key = `signup|${req.ip}`;
  const fail = (msg: string, status = 400) => res.status(status).send(signupPage({ next, name, email, error: msg }));
  if (loginBlocked(key)) return fail('Muitos cadastros a partir desta rede. Tente mais tarde.', 429);
  try {
    const u = await registerUser({
      name, email,
      password: String(req.body.password ?? '').slice(0, 300),
      confirm: String(req.body.confirm ?? '').slice(0, 300),
    });
    recordLoginFailure(key); // conta cadastros por IP (limite de 5 em 15 min)
    startSession(req, res, await createSession(u.id, req.ip ?? null, req.headers['user-agent'] ?? null));
    res.redirect(303, next === '/conta' ? '/conta?bemvindo=1' : next);
  } catch (e) {
    if (e instanceof SignupError) return fail(e.message, e.message.includes('já tem cadastro') ? 409 : 400);
    throw e;
  }
}));

app.get('/conta', (req, res) => {
  const u = res.locals.user;
  if (!u) return res.redirect(303, '/entrar?next=%2Fconta');
  res.send(accountPage(u, req.query.bemvindo ? { type: 'ok', text: 'Conta criada. Bem-vindo ao Notara!' } : undefined));
});

app.post('/entrar', wrap(async (req, res) => {
  const email = String(req.body.email ?? '').trim().slice(0, 200);
  const password = String(req.body.password ?? '').slice(0, 200);
  const next = safeNext(req.body.next);
  const key = `${req.ip}|${email.toLowerCase()}`;
  const fail = (msg: string, status = 401) => res.status(status).send(loginPage({ next, email, error: msg }));

  if (loginBlocked(key)) return fail('Muitas tentativas. Aguarde 15 minutos e tente de novo.', 429);
  if (!email || !password) return fail('Informe e-mail e senha.', 400);

  const user = await checkCredentials(email, password);
  if (!user) {
    recordLoginFailure(key);
    return fail('E-mail ou senha inválidos.');
  }
  startSession(req, res, await createSession(user.id, req.ip ?? null, req.headers['user-agent'] ?? null));
  res.redirect(303, next);
}));

app.post('/sair', wrap(async (req, res) => {
  await destroySession(cookieOf(req, SESSION_COOKIE));
  const secure = isHttps(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  res.redirect(303, '/');
}));

// ---------- Admin (exige sessão com papel admin) ----------
function requireAdmin(): express.RequestHandler {
  return (req, res, next) => {
    if (res.locals.user?.isAdmin) return next();
    if (res.locals.user) return res.status(403).send(forbiddenPage()); // logado sem papel admin: sem loop de login
    res.redirect(303, `/entrar?next=${encodeURIComponent(req.originalUrl)}`);
  };
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

app.get('/admin', requireAdmin(), wrap(async (req, res) => {
  const flash = req.query.ok ? { type: 'ok' as const, text: `Artista “${String(req.query.ok)}” salvo.` }
    : req.query.erro ? { type: 'erro' as const, text: String(req.query.erro) } : undefined;
  res.send(adminPage(await listArtists(), String(req.query.q ?? '').slice(0, 100), flash));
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

app.get('/admin/artistas/:slug/editar', requireAdmin(), wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.slug));
  if (!a) return res.status(404).send(notFound('Artista'));
  const flash = req.query.erro ? { type: 'erro' as const, text: String(req.query.erro) }
    : req.query.ok ? { type: 'ok' as const, text: 'Alterações salvas.' } : undefined;
  res.send(editArtistPage(a, flash));
}));

app.post('/admin/artistas/:slug/editar', requireAdmin(), upload.single('foto'), wrap(async (req, res) => {
  const slug = String(req.params.slug);
  const body = req.body as Record<string, string | undefined>;
  const back = `/admin/artistas/${encodeURIComponent(slug)}/editar`;
  try {
    await updateArtist(slug, {
      name: body.name ?? '',
      bio: body.bio ?? null,
      countryCode: body.country_code ?? null,
      photo: req.file && req.file.size > 0 ? { buffer: req.file.buffer } : null,
      removePhoto: body.remove_photo === '1',
    });
    return res.redirect(303, `${back}?ok=1`);
  } catch (e) {
    if (e instanceof ValidationError) return res.redirect(303, `${back}?erro=${encodeURIComponent(e.message)}`);
    throw e;
  }
}));

// Multer: erro de tamanho/arquivo vira resposta amigável.
app.use((err: Error & { code?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    const back = req.path.endsWith('/editar') ? req.path : '/admin';
    return res.redirect(303, `${back}?erro=${encodeURIComponent('Foto acima de 5 MB.')}`);
  }
  next(err);
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[erro]', err.name); // sem stack/detalhes ao cliente
  res.status(500).send(page('Erro', '<section class="empty-state"><h1>Erro interno</h1><p><a href="/">Voltar ao início</a></p></section>'));
});

// ---------- Boot ----------
const port = Number(process.env.PORT ?? 3000);
await ensureAdminUser();
await purgeExpiredSessions();
app.listen(port, () => console.log(`Notara em http://localhost:${port}`));
