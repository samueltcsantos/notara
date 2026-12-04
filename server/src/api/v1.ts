// API pública somente leitura: /api/v1. Toda rota exige chave (apiKeyGate) e custa 1 crédito por requisição.
// Os endpoints do site (/dados/*) NÃO são esta API: têm outro caminho e não cobram nem aceitam chave.
import express, { type NextFunction, type Request, type Response } from 'express';
import { apiKeyGate } from '../middleware/api-v1.ts';
import { apiError } from './errors.ts';
import { API_BASE, ENDPOINTS } from './spec.ts';
import { artistSongs, getAlbum, getArtist, getSong, listArtists, parsePage, search, songLyrics } from '../services/catalog-api.ts';

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).catch(next); };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const apiV1 = express.Router();
apiV1.use(apiKeyGate());

apiV1.get('/', (_req, res) => {
  res.json({
    name: 'NOTARA API',
    version: 'v1',
    docs: '/docs',
    endpoints: ENDPOINTS.map((e) => `${e.method} ${API_BASE}${e.path}`),
  });
});

apiV1.get('/search', wrap(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return apiError(res, 400, 'invalid_query', 'Informe o parâmetro q com pelo menos 2 caracteres.');
  res.json(await search(q));
}));

apiV1.get('/artists', wrap(async (req, res) => {
  const p = parsePage(req.query as Record<string, unknown>);
  const r = await listArtists(p);
  res.json({ data: r.items, pagination: { page: p.page, size: p.size, total: r.total } });
}));

apiV1.get('/artists/:slug', wrap(async (req, res) => {
  const a = await getArtist(req.params.slug);
  if (!a) return apiError(res, 404, 'not_found', 'Artista não encontrado.');
  res.json(a);
}));

apiV1.get('/artists/:slug/songs', wrap(async (req, res) => {
  const a = await getArtist(req.params.slug);
  if (!a) return apiError(res, 404, 'not_found', 'Artista não encontrado.');
  const p = parsePage(req.query as Record<string, unknown>);
  const r = await artistSongs(a.id, p);
  res.json({ data: r.items, pagination: { page: p.page, size: p.size, total: r.total } });
}));

apiV1.get('/albums/:artistSlug/:albumSlug', wrap(async (req, res) => {
  const al = await getAlbum(req.params.artistSlug, req.params.albumSlug);
  if (!al) return apiError(res, 404, 'not_found', 'Álbum não encontrado.');
  res.json(al);
}));

apiV1.get('/songs/:id', wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return apiError(res, 404, 'not_found', 'Música não encontrada.');
  const s = await getSong(req.params.id);
  if (!s) return apiError(res, 404, 'not_found', 'Música não encontrada.');
  res.json(s);
}));

apiV1.get('/songs/:id/lyrics', wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return apiError(res, 404, 'not_found', 'Música não encontrada.');
  const ly = await songLyrics(req.params.id);
  if (!ly) return apiError(res, 404, 'lyrics_not_found', 'Sem letra publicada para esta música.');
  res.set('Cache-Control', 'private, max-age=300');
  res.json(ly);
}));

apiV1.use((_req, res) => apiError(res, 404, 'not_found', `Rota não encontrada. Veja a documentação em /docs.`));

apiV1.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[api]', err.name); // sem stack nem detalhes ao cliente
  apiError(res, 500, 'internal_error', 'Erro interno. Tente de novo.');
});
