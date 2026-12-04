// Fonte única da documentação pública (/docs). Cada endpoint aqui precisa existir em api/v1.ts.
// Exemplos usam identificadores fictícios: não representam o catálogo real.
// summary e desc são CHAVES de tradução (i18n): o texto sai no idioma de quem lê a documentação.
import type { Key } from '../i18n/index.ts';

export interface Param { name: string; where: 'path' | 'query'; type: string; required?: boolean; desc: Key }
export interface Endpoint {
  method: 'GET';
  path: string; // relativo a /api/v1
  summary: Key;
  params: Param[];
  example: unknown;
}

export const API_BASE = '/api/v1';

export const ENDPOINTS: Endpoint[] = [
  {
    method: 'GET',
    path: '/search',
    summary: 'api.s.search',
    params: [{ name: 'q', where: 'query', type: 'string', required: true, desc: 'api.p.q' }],
    example: {
      artists: [{ name: 'Artista Exemplo', slug: 'artista-exemplo' }],
      albums: [{ title: 'Álbum Exemplo', slug: 'album-exemplo', artist: 'Artista Exemplo', artist_slug: 'artista-exemplo' }],
      songs: [{ id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo', artist: 'Artista Exemplo', artist_slug: 'artista-exemplo' }],
    },
  },
  {
    method: 'GET',
    path: '/artists',
    summary: 'api.s.artists',
    params: [
      { name: 'page', where: 'query', type: 'integer', desc: 'api.p.page' },
      { name: 'size', where: 'query', type: 'integer', desc: 'api.p.size' },
    ],
    example: {
      data: [{ id: '7d2e…', name: 'Artista Exemplo', slug: 'artista-exemplo', country_code: 'BR', has_photo: false }],
      pagination: { page: 1, size: 20, total: 1 },
    },
  },
  {
    method: 'GET',
    path: '/artists/{slug}',
    summary: 'api.s.artist',
    params: [{ name: 'slug', where: 'path', type: 'string', required: true, desc: 'api.p.artist' }],
    example: { id: '7d2e…', name: 'Artista Exemplo', slug: 'artista-exemplo', bio: null, country_code: 'BR', has_photo: false },
  },
  {
    method: 'GET',
    path: '/artists/{slug}/songs',
    summary: 'api.s.artistSongs',
    params: [
      { name: 'slug', where: 'path', type: 'string', required: true, desc: 'api.p.artist' },
      { name: 'page', where: 'query', type: 'integer', desc: 'api.p.page' },
      { name: 'size', where: 'query', type: 'integer', desc: 'api.p.size' },
    ],
    example: {
      data: [{ id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo', duration_seconds: 215, is_instrumental: false, has_lyrics: true }],
      pagination: { page: 1, size: 20, total: 1 },
    },
  },
  {
    method: 'GET',
    path: '/albums/{artistSlug}/{albumSlug}',
    summary: 'api.s.album',
    params: [
      { name: 'artistSlug', where: 'path', type: 'string', required: true, desc: 'api.p.artistSlug' },
      { name: 'albumSlug', where: 'path', type: 'string', required: true, desc: 'api.p.albumSlug' },
    ],
    example: {
      id: '5a9e…', title: 'Álbum Exemplo', slug: 'album-exemplo', album_type: 'album', release_date: null,
      artist_slug: 'artista-exemplo', artist_name: 'Artista Exemplo',
      tracks: [{ id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo', disc_number: 1, track_number: 1, duration_seconds: 215, is_instrumental: false, has_lyrics: true }],
    },
  },
  {
    method: 'GET',
    path: '/songs/{id}',
    summary: 'api.s.song',
    params: [{ name: 'id', where: 'path', type: 'uuid', required: true, desc: 'api.p.songId' }],
    example: {
      id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo',
      duration_seconds: 215, is_instrumental: false, artist_slug: 'artista-exemplo', artist_name: 'Artista Exemplo',
      has_lyrics: true, albums: [{ title: 'Álbum Exemplo', slug: 'album-exemplo' }],
    },
  },
  {
    method: 'GET',
    path: '/songs/{id}/lyrics',
    summary: 'api.s.lyrics',
    params: [{ name: 'id', where: 'path', type: 'uuid', required: true, desc: 'api.p.songIdPlain' }],
    example: { songId: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', plain: 'Primeira linha\nSegunda linha', synced: '[00:01.00] Primeira linha\n[00:03.50] Segunda linha' },
  },
];
