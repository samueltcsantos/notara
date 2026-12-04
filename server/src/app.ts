// Composição do app Express. Ordem importa:
//  1) webhook (corpo bruto, sem sessão) · 2) API pública /api/v1 (chave, sem cookie) ·
//  3) sessão, CSRF e páginas do site · 4) áreas autenticadas · 5) erros.
import express from 'express';
import { join } from 'node:path';
import { pool } from './db/pool.ts';
import { getSessionUser, SESSION_COOKIE } from './services/sessions.ts';
import { getArtistBySlug, getArtistPhoto, getDiscography, listArtists } from './services/artists.ts';
import { getSongLyrics, plainTextOf, lrcTextOf, downloadName } from './services/lyrics.ts';
import { search, songLyrics } from './services/catalog-api.ts';
import { artistPage, songPage, homePage, searchPage } from './views/catalog.ts';
import { notFound, page, navHtml } from './views/layout.ts';
import { termsPage, privacyPage } from './views/legal.ts';
import { docsPage } from './views/docs.ts';
import { apiV1 } from './api/v1.ts';
import { webhookRouter } from './routes/webhooks.ts';
import { sessionRouter } from './routes/session.ts';
import { developerRouter } from './routes/developer.ts';
import { adminRouter } from './routes/admin.ts';
import { cookieOf, wrap } from './http.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  // 1) Webhook da AbacatePay: corpo BRUTO (a assinatura é sobre os bytes), sem sessão nem CSRF.
  app.use('/webhooks', webhookRouter);

  // 2) API pública: autenticada por chave, sem cookie. Não passa pela checagem de CSRF do site.
  app.use('/api/v1', apiV1);

  // Cabeçalhos de segurança para o site.
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));
  app.use(express.static(join(import.meta.dirname, '..', 'public'), { maxAge: '1h' }));

  // Usuário da sessão (cookie HttpOnly). Falha de banco aqui vira "sem sessão", não derruba a página.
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
  app.use((_req, res, next) => {
    const send = res.send.bind(res) as (b?: unknown) => express.Response;
    res.send = ((body?: unknown) => {
      if (typeof body === 'string' && body.includes('<!--NAV-->')) body = body.replace('<!--NAV-->', navHtml(res.locals.user));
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

  // Endpoints do SITE (usados pelo frontend em public/app.js). Não são a API: não cobram e não aceitam chave.
  app.get('/dados/letra/:id', wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'id inválido' });
    const ly = await songLyrics(req.params.id);
    if (!ly) return res.status(404).json({ error: 'letra indisponível' });
    res.set('Cache-Control', 'private, max-age=300').json(ly);
  }));

  app.get('/dados/busca', wrap(async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    res.json(q.length >= 2 ? await search(q) : { artists: [], albums: [], songs: [] });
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

  // Páginas institucionais e documentação (públicas).
  app.get('/termos', (_req, res) => res.send(termsPage()));
  app.get('/privacidade', (_req, res) => res.send(privacyPage()));
  app.get('/docs', (_req, res) => res.send(docsPage()));

  // ---------- Sessão, desenvolvedor e administração ----------
  app.use(sessionRouter);
  app.use('/desenvolvedor', developerRouter);
  app.use('/admin', adminRouter);

  // ---------- Erros ----------
  app.use((req, res) => {
    res.status(404).send(notFound('Página'));
  });

  // Multer: erro de tamanho de foto vira resposta amigável.
  app.use((err: Error & { code?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err.code === 'LIMIT_FILE_SIZE') return res.redirect(303, `/admin?erro=${encodeURIComponent('Foto acima de 5 MB.')}`);
    next(err);
  });

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[erro]', err.name); // sem stack/detalhes ao cliente
    res.status(500).send(page('Erro', '<section class="empty"><h1>Erro interno</h1><p><a href="/">Voltar ao início</a></p></section>'));
  });

  return app;
}
