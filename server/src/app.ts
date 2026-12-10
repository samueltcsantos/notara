import express from 'express';
import multer from 'multer';
import { join } from 'node:path';
import { pool } from './db/pool.ts';
import { webhookRouter } from './routes/webhooks.ts';
import { apiV1 } from './api/v1.ts';
import { developerRouter } from './routes/developer.ts';
import { adminRouter } from './routes/admin.ts';
import { requireAdmin } from './http.ts';
import { termsPage, privacyPage } from './views/legal.ts';
import { docsPage } from './views/docs.ts';
import { ensureAdminUser, registerUser, SignupError } from './services/auth.ts';
import {
  SESSION_COOKIE, SESSION_TTL_MS, checkCredentials, createSession, getSessionUser, destroySession,
  loginBlocked, recordLoginFailure, purgeExpiredSessions,
} from './services/sessions.ts';
import {
  createArtist, updateArtist, getArtistBySlug, listArtists, listArtistsPage, listArtistsAdmin, getArtistPhoto,
  getAlbumsPage, getAlbum, updateAlbum, getAlbumCover,
  ValidationError, ConflictError, PHOTO_MAX_BYTES,
} from './services/artists.ts';
import { getSongLyrics, plainTextOf, lrcTextOf, lrcDisplayOf, downloadName } from './services/lyrics.ts';
import { artistPage, albumPage, artistsPage, songPage, homePage, searchPage } from './views/catalog.ts';
import { adminPage, editArtistPage, editAlbumPage } from './views/admin.ts';
import { getArtistHighlights } from './services/related.ts';
import { notFound, messagePage, fillNav } from './views/layout.ts';
import {
  t, isKey, isLocale, runWithLocale, fromAcceptLanguage, DEFAULT_LOCALE, LOCALE_COOKIE, type Locale,
} from './i18n/index.ts';
import { loginPage, signupPage, accountPage, forbiddenPage } from './views/auth.ts';
import { TERMS_VERSION } from './config/billing.ts';
import { ingestRouter } from './routes/ingestApi.ts';

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
// Webhook da AbacatePay: corpo bruto, sem sessão nem idioma.
app.use('/webhooks', webhookRouter);
// API pública (somente leitura, exige chave nt_…, cobrança por requisição). Não é a rota do site.
app.use('/api/v1', apiV1);
// Escrita de importação (token INGEST_API_TOKEN). Fora de /api/v1 de propósito: a API pública é só leitura.
app.use('/internal/ingest', ingestRouter());

// ---------- Idioma ----------
// Prioridade: ?lang= na URL (e grava o cookie) > cookie notara_lang > Accept-Language do navegador > português.
const LANG_MAX_AGE = 365 * 24 * 60 * 60;
function langCookie(req: express.Request, locale: Locale): string {
  const secure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LANG_MAX_AGE}; SameSite=Lax${secure}`;
}
app.use((req, res, next) => {
  let locale: Locale | null = null;
  if (isLocale(req.query.lang)) {
    locale = req.query.lang;
    res.append('Set-Cookie', langCookie(req, locale));
  }
  if (!locale) {
    const c = /(?:^|;\s*)notara_lang=([a-z]{2,3})/.exec(req.headers.cookie ?? '')?.[1];
    if (isLocale(c)) locale = c;
  }
  locale ??= fromAcceptLanguage(req.headers['accept-language']) ?? DEFAULT_LOCALE;
  res.locals.locale = locale;
  res.setHeader('Content-Language', locale);
  res.vary('Cookie').vary('Accept-Language');
  runWithLocale(locale, next);
});

// Troca de idioma pelo seletor: grava o cookie e volta para a página de origem (só caminhos internos).
app.get('/idioma', (req, res) => {
  const volta = typeof req.query.volta === 'string' && req.query.volta.startsWith('/') && !req.query.volta.startsWith('//')
    && !req.query.volta.startsWith('/\\') ? req.query.volta : '/';
  if (isLocale(req.query.l)) res.append('Set-Cookie', langCookie(req, req.query.l));
  res.redirect(303, volta);
});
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
      res.locals.user = u ? { id: u.id, name: u.name, email: u.email, isAdmin: u.roles.includes('admin') } : null;
      next();
    })
    .catch(() => { res.locals.user = null; next(); });
});

// Preenche o cabeçalho conforme a sessão (o marcador <!--NAV--> fica no layout).
app.use((req, res, next) => {
  const send = res.send.bind(res) as (b?: unknown) => express.Response;
  res.send = ((body?: unknown) => {
    if (typeof body === 'string' && body.includes('<!--NAV-->')) {
      body = fillNav(body, res.locals.user, req.originalUrl);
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
    return res.status(403).send(messagePage('error.title', 'error.refused'));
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
  const pagina = Number.parseInt(String(req.query.pagina ?? '1'), 10);
  const data = await listArtistsPage({ letra, pais, page: Number.isFinite(pagina) ? pagina : 1 });
  // Página além da última: redireciona para a última válida (URL canônica).
  if (Number.isFinite(pagina) && pagina > data.pages) {
    const q = new URLSearchParams();
    if (pais) q.set('pais', pais);
    if (letra) q.set('letra', letra);
    if (data.pages > 1) q.set('pagina', String(data.pages));
    return res.redirect(302, `/artistas${q.toString() ? `?${q}` : ''}`);
  }
  res.send(artistsPage(data, { letra, pais }));
}));

app.get('/busca', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.send(searchPage(q, q.length >= 2 ? await search(q) : { artists: [], albums: [], songs: [] }));
}));

app.get('/artista/:slug', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.slug));
  if (!a) return res.status(404).send(notFound('notfound.artist'));
  const pagina = Number.parseInt(String(req.query.pagina ?? '1'), 10);
  const d = await getAlbumsPage(a.id, Number.isFinite(pagina) ? pagina : 1);
  if (Number.isFinite(pagina) && pagina > d.pages) {
    return res.redirect(302, `/artista/${encodeURIComponent(a.slug)}${d.pages > 1 ? `?pagina=${d.pages}` : ''}`);
  }
  res.send(artistPage(a, d));
}));

app.get('/album/:artist/:album', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.artist));
  if (!a) return res.status(404).send(notFound('notfound.artist'));
  const al = await getAlbum(a.id, String(req.params.album));
  if (!al) return res.status(404).send(notFound('notfound.album'));
  res.send(albumPage(a, al));
}));

app.get('/musica/:artist/:song', wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT s.id, s.title, s.slug, s.duration_seconds, ar.id artist_id, ar.name artist_name, ar.slug artist_slug FROM songs s
       JOIN artists ar ON ar.id = s.primary_artist_id WHERE ar.slug = $1 AND s.slug = $2`,
    [req.params.artist, req.params.song],
  );
  const s = r.rows[0];
  if (!s) return res.status(404).send(notFound('notfound.song'));
  const alb = (await pool.query(
    'SELECT al.id, al.title, al.slug FROM album_tracks at JOIN albums al ON al.id = at.album_id WHERE at.song_id = $1 LIMIT 1', [s.id])).rows[0];
  if (alb) {
    alb.tracks = (await pool.query(
      `SELECT s.id, s.title, s.slug, at.track_number FROM album_tracks at JOIN songs s ON s.id = at.song_id
        WHERE at.album_id = $1 ORDER BY at.disc_number, at.track_number`, [alb.id])).rows;
  }
  const ly = await getSongLyrics(s.id);
  const related = await getArtistHighlights(s.artist_id, alb?.id ?? null, [s.id, ...(alb?.tracks ?? []).map((x: { id: string }) => x.id)]);
  res.send(songPage(s.artist_slug, s.artist_name, { id: s.id, title: s.title, slug: s.slug, duration_seconds: s.duration_seconds }, alb ?? null, ly?.content ?? null, related, ly?.sourceName ?? null));
}));

// Foto: proxy (bucket privado). Cache curto e imutável: o nome do objeto é o sha256.
app.get('/media/artistas/:slug/foto', wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.slug));
  if (!a?.image_key || !a.image_mime) return res.status(404).end();
  res.type(a.image_mime).set('Cache-Control', 'public, max-age=86400').send(await getArtistPhoto(a.image_key));
}));

app.get('/media/albuns/:id/capa', wrap(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).end();
  const c = await getAlbumCover(String(req.params.id));
  if (!c) return res.status(404).end();
  res.type(c.mime).set('Cache-Control', 'public, max-age=86400').send(await getArtistPhoto(c.key));
}));

// Letra para o painel (JSON), mesmo gate de rascunho da página.
app.get('/dados/letra/:id', wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const ly = await getSongLyrics(req.params.id);
  if (!ly) return res.status(404).json({ error: 'letra indisponível' });
  res.set('Cache-Control', 'private, max-age=300').json({
    songId: ly.songId, plain: plainTextOf(ly.content), synced: lrcDisplayOf(ly.content),   // painel = leitura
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
  if (!text) return res.status(404).type('text').send(t('lyrics.noVersion', { fmt: ext.toUpperCase() }));
  res.attachment(downloadName(ly.artistName, ly.songTitle, ext));
  res.set('Content-Type', 'text/plain; charset=utf-8').send(text + '\n');
}));

app.get('/health', wrap(async (_req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));

app.get('/dados/busca', wrap(async (req, res) => {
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
  if (loginBlocked(key)) return fail(t('signup.tooMany'), 429);
  if (req.body.accept_terms !== 'on') return fail(t('signup.mustAccept'));
  try {
    const u = await registerUser({
      name, email,
      password: String(req.body.password ?? '').slice(0, 300),
      confirm: String(req.body.confirm ?? '').slice(0, 300),
    }, TERMS_VERSION);
    recordLoginFailure(key); // conta cadastros por IP (limite de 5 em 15 min)
    startSession(req, res, await createSession(u.id, req.ip ?? null, req.headers['user-agent'] ?? null));
    res.redirect(303, next === '/conta' ? '/conta?bemvindo=1' : next);
  } catch (e) {
    if (e instanceof SignupError) return fail(t(e.message), e.message === 'err.emailTaken' ? 409 : 400);
    throw e;
  }
}));

app.get('/conta', (req, res) => {
  const u = res.locals.user;
  if (!u) return res.redirect(303, '/entrar?next=%2Fconta');
  res.send(accountPage(u, req.query.bemvindo ? { type: 'ok', text: t('account.welcome') } : undefined));
});

app.post('/entrar', wrap(async (req, res) => {
  const email = String(req.body.email ?? '').trim().slice(0, 200);
  const password = String(req.body.password ?? '').slice(0, 200);
  const next = safeNext(req.body.next);
  const key = `${req.ip}|${email.toLowerCase()}`;
  const fail = (msg: string, status = 401) => res.status(status).send(loginPage({ next, email, error: msg }));

  if (loginBlocked(key)) return fail(t('login.tooMany'), 429);
  if (!email || !password) return fail(t('login.missing'), 400);

  const user = await checkCredentials(email, password);
  if (!user) {
    recordLoginFailure(key);
    return fail(t('login.invalid'));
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

// ---------- Admin de artistas (requireAdmin vem de http.ts) ----------

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

app.get('/admin', requireAdmin(), wrap(async (req, res) => {
  const flash = req.query.ok ? { type: 'ok' as const, text: t('admin.saved', { slug: String(req.query.ok).slice(0, 120) }) }
    : isKey(req.query.erro) ? { type: 'erro' as const, text: t(req.query.erro) } : undefined;
  const q = String(req.query.q ?? '').slice(0, 100);
  const pagina = Number.parseInt(String(req.query.pagina ?? '1'), 10);
  const d = await listArtistsAdmin({ q, page: Number.isFinite(pagina) ? pagina : 1 });
  if (Number.isFinite(pagina) && pagina > d.pages) {
    const s = new URLSearchParams(); if (q) s.set('q', q); if (d.pages > 1) s.set('pagina', String(d.pages));
    return res.redirect(302, `/admin${s.toString() ? `?${s}` : ''}`);
  }
  res.send(adminPage(d, q, flash));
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
  if (!a) return res.status(404).send(notFound('notfound.artist'));
  const flash = isKey(req.query.erro) ? { type: 'erro' as const, text: t(req.query.erro) }
    : req.query.ok ? { type: 'ok' as const, text: t('edit.saved') } : undefined;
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

// Álbum: título, tipo e capa. O slug não muda.
app.get('/admin/album/:artist/:album/editar', requireAdmin(), wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.artist));
  const al = a && await getAlbum(a.id, String(req.params.album));
  if (!a || !al) return res.status(404).send(notFound('notfound.album'));
  const flash = isKey(req.query.erro) ? { type: 'erro' as const, text: t(req.query.erro) }
    : req.query.ok ? { type: 'ok' as const, text: t('edit.saved') } : undefined;
  res.send(editAlbumPage(a, al, flash));
}));

app.post('/admin/album/:artist/:album/editar', requireAdmin(), upload.single('capa'), wrap(async (req, res) => {
  const a = await getArtistBySlug(String(req.params.artist));
  const al = a && await getAlbum(a.id, String(req.params.album));
  if (!a || !al) return res.status(404).send(notFound('notfound.album'));
  const body = req.body as Record<string, string | undefined>;
  const back = `/admin/album/${encodeURIComponent(a.slug)}/${encodeURIComponent(al.slug)}/editar`;
  try {
    await updateAlbum(al.id, {
      title: body.title ?? '',
      type: body.album_type ?? null,
      cover: req.file && req.file.size > 0 ? { buffer: req.file.buffer } : null,
      removeCover: body.remove_cover === '1',
    });
    return res.redirect(303, `${back}?ok=1`);
  } catch (e) {
    if (e instanceof ValidationError) return res.redirect(303, `${back}?erro=${encodeURIComponent(e.message)}`);
    throw e;
  }
}));

// Institucional e documentação da API (públicos).
app.get('/termos', (_req, res) => res.send(termsPage()));
app.get('/privacidade', (_req, res) => res.send(privacyPage()));
app.get('/docs', (_req, res) => res.send(docsPage()));

// Área do desenvolvedor (login) e administração de usuários/pagamentos (admin).
app.use('/desenvolvedor', developerRouter);
app.use('/admin', adminRouter);

// Multer: erro de tamanho/arquivo vira resposta amigável.
app.use((err: Error & { code?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    const back = req.path.endsWith('/editar') ? req.path : '/admin';
    return res.redirect(303, `${back}?erro=err.photoTooBig`);
  }
  next(err);
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[erro]', err.name); // sem stack/detalhes ao cliente
  res.status(500).send(messagePage('error.title', 'error.internal'));
});

/** App montado, sem subir o servidor (usado pelo server.ts e pelos testes). */
export function buildApp(): express.Express {
  return app;
}
