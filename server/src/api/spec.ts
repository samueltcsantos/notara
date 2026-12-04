// Fonte única da documentação pública (/docs). Cada endpoint aqui precisa existir em api/v1.ts.
// Exemplos usam identificadores fictícios: não representam o catálogo real.
export interface Param { name: string; where: 'path' | 'query'; type: string; required?: boolean; desc: string }
export interface Endpoint {
  method: 'GET';
  path: string; // relativo a /api/v1
  summary: string;
  params: Param[];
  example: unknown;
}

export const API_BASE = '/api/v1';

export const ENDPOINTS: Endpoint[] = [
  {
    method: 'GET',
    path: '/search',
    summary: 'Busca artistas, álbuns e músicas pelo nome (ignora acentos e maiúsculas).',
    params: [{ name: 'q', where: 'query', type: 'string', required: true, desc: 'Texto da busca, mínimo 2 caracteres.' }],
    example: {
      artists: [{ name: 'Artista Exemplo', slug: 'artista-exemplo' }],
      albums: [{ title: 'Álbum Exemplo', slug: 'album-exemplo', artist: 'Artista Exemplo', artist_slug: 'artista-exemplo' }],
      songs: [{ id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo', artist: 'Artista Exemplo', artist_slug: 'artista-exemplo' }],
    },
  },
  {
    method: 'GET',
    path: '/artists',
    summary: 'Lista artistas publicados, em ordem alfabética, com paginação.',
    params: [
      { name: 'page', where: 'query', type: 'integer', desc: 'Página (padrão 1).' },
      { name: 'size', where: 'query', type: 'integer', desc: 'Itens por página, de 1 a 50 (padrão 20).' },
    ],
    example: {
      data: [{ id: '7d2e…', name: 'Artista Exemplo', slug: 'artista-exemplo', country_code: 'BR', has_photo: false }],
      pagination: { page: 1, size: 20, total: 1 },
    },
  },
  {
    method: 'GET',
    path: '/artists/{slug}',
    summary: 'Dados de um artista: nome, país e biografia.',
    params: [{ name: 'slug', where: 'path', type: 'string', required: true, desc: 'Identificador do artista (campo slug).' }],
    example: { id: '7d2e…', name: 'Artista Exemplo', slug: 'artista-exemplo', bio: null, country_code: 'BR', has_photo: false },
  },
  {
    method: 'GET',
    path: '/artists/{slug}/songs',
    summary: 'Músicas do artista (como artista principal), com paginação.',
    params: [
      { name: 'slug', where: 'path', type: 'string', required: true, desc: 'Identificador do artista.' },
      { name: 'page', where: 'query', type: 'integer', desc: 'Página (padrão 1).' },
      { name: 'size', where: 'query', type: 'integer', desc: 'Itens por página, de 1 a 50 (padrão 20).' },
    ],
    example: {
      data: [{ id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo', duration_seconds: 215, is_instrumental: false, has_lyrics: true }],
      pagination: { page: 1, size: 20, total: 1 },
    },
  },
  {
    method: 'GET',
    path: '/albums/{artistSlug}/{albumSlug}',
    summary: 'Álbum com a lista de faixas, na ordem do disco.',
    params: [
      { name: 'artistSlug', where: 'path', type: 'string', required: true, desc: 'Slug do artista.' },
      { name: 'albumSlug', where: 'path', type: 'string', required: true, desc: 'Slug do álbum.' },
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
    summary: 'Dados de uma música: duração, artista, álbuns e se há letra publicada.',
    params: [{ name: 'id', where: 'path', type: 'uuid', required: true, desc: 'Identificador da música (campo id das listagens).' }],
    example: {
      id: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', title: 'Música Exemplo', slug: 'musica-exemplo',
      duration_seconds: 215, is_instrumental: false, artist_slug: 'artista-exemplo', artist_name: 'Artista Exemplo',
      has_lyrics: true, albums: [{ title: 'Álbum Exemplo', slug: 'album-exemplo' }],
    },
  },
  {
    method: 'GET',
    path: '/songs/{id}/lyrics',
    summary: 'Letra da música em texto (plain) e em formato LRC sincronizado (synced). 404 quando não há letra publicada.',
    params: [{ name: 'id', where: 'path', type: 'uuid', required: true, desc: 'Identificador da música.' }],
    example: { songId: '3f1c2b9e-6a1d-4c7e-9b2a-0d5e8f7a1c44', plain: 'Primeira linha\nSegunda linha', synced: '[00:01.00] Primeira linha\n[00:03.50] Segunda linha' },
  },
];
