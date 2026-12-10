import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ValidationError, ConflictError } from '../services/artists.ts';
import { tIn } from '../i18n/index.ts';
import { linkSongsToAlbums } from '../services/album-links.ts';
import { NotFoundError, findSongBySource, upsertAlbum, upsertArtist, upsertLyrics, upsertTrack } from '../services/ingest.ts';

// REST de escrita para importação. Autenticação: Authorization: Bearer <INGEST_API_TOKEN>.
// Sem o token configurado no servidor (>=24 chars), a API de escrita fica DESLIGADA (404).
const sha = (s: string) => createHash('sha256').update(s).digest();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function ingestRouter(): express.Router {
  const r = express.Router();
  r.use((req, res, next) => {
    const token = process.env.INGEST_API_TOKEN;
    if (!token || token.length < 24) return res.status(404).json({ error: 'not_found' });
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    if (!m || !timingSafeEqual(sha(m[1]!), sha(token))) return res.status(401).json({ error: 'unauthorized' });
    next();
  });
  r.use(express.json({ limit: '1mb' }));

  const h = (fn: (req: express.Request) => Promise<{ status: number; body: unknown }>): express.RequestHandler =>
    (req, res, next) => {
      fn(req).then((o) => res.status(o.status).json(o.body)).catch((e) => {
        if (e instanceof ValidationError) return res.status(422).json({ error: 'validation', message: tIn('pt', e.message) });
        if (e instanceof NotFoundError) return res.status(404).json({ error: 'not_found', message: e.message });
        if (e instanceof ConflictError) return res.status(409).json({ error: 'conflict', message: tIn('pt', e.message) });
        next(e);
      });
    };
  const body = (req: express.Request) => (req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {});
  const slugParam = (v: string | undefined) => { if (!v || !SLUG.test(v)) throw new ValidationError('Slug inválido.'); return v; };

  r.post('/artists', h(async (req) => {
    const a = await upsertArtist(body(req));
    return { status: a.created ? 201 : 200, body: a };
  }));
  r.post('/artists/:artist/albums', h(async (req) => {
    const a = await upsertAlbum(slugParam(req.params.artist), body(req));
    return { status: a.created ? 201 : 200, body: a };
  }));
  r.post('/artists/:artist/albums/:album/tracks', h(async (req) => {
    const s = await upsertTrack(slugParam(req.params.artist), slugParam(req.params.album), body(req));
    return { status: 200, body: s };
  }));
  // Acha a música pela fonte da importação (ex.: lrclib + id da faixa) e diz de qual fonte é a letra atual.
  r.get('/songs/by-source/:name/:id', h(async (req) => {
    const s = await findSongBySource(String(req.params.name), String(req.params.id));
    if (!s) throw new NotFoundError('Música não encontrada.');
    return { status: 200, body: s };
  }));
  r.post('/artists/:artist/album-links', h(async (req) => {
    const b = body(req);
    const rep = await linkSongsToAlbums(slugParam(req.params.artist), b.links as { album: string; title: string }[], b.dryRun === true);
    return { status: 200, body: rep };
  }));
  r.post('/songs/:id/lyrics', h(async (req) => {
    if (!UUID.test(req.params.id!)) throw new ValidationError('Id inválido.');
    const l = await upsertLyrics(req.params.id!, body(req));
    return { status: l.created ? 201 : 200, body: l };
  }));
  return r;
}
