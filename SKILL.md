---
name: NOTARA-platform
description: Implementa a plataforma NOTARA, um catálogo musical nacional com letras, cifras, partituras, PWA offline, API REST e servidor MCP, usando Node.js, Express, React, TypeScript e PostgreSQL.
---

# Skill: Implementação da plataforma NOTARA

## 1. Missão do agente

Você é o agente responsável por projetar, implementar, testar e documentar a plataforma **NOTARA**. O produto deve ser uma referência brasileira para descoberta e consulta de conteúdo musical, com arquitetura preparada para escala e integração por terceiros.

O produto reúne:

- Catálogo de músicas, artistas, bandas, álbuns, compositores e gêneros.
- Letras (lyrics), com versões, idioma, autoria e situação de direitos.
- Cifras estruturadas, com acordes, tonalidade, capotraste, afinação, instrumento e versões.
- Partituras em PDF e imagem, com metadados musicais e variantes.
- Busca rápida por música, trecho de letra, artista, álbum, compositor e gênero.
- Contas de usuário, favoritos, histórico, listas e conteúdo salvo para uso offline.
- Painel editorial para cadastro, revisão, publicação e gestão de direitos.
- API REST versionada para clientes externos.
- Servidor MCP para agentes de IA e aplicações compatíveis.
- PWA mobile-first com instalação e suporte offline para conteúdo salvo pelo usuário.

Não implemente tudo em um único arquivo ou módulo. Construa um monólito modular, com fronteiras claras e contratos explícitos.

## 2. Regras obrigatórias de execução

1. Antes de alterar o projeto, inspecione a estrutura existente, `package.json`, documentação, variáveis de ambiente e testes.
2. Não sobrescreva código ou decisões existentes sem entender o impacto.
3. Use TypeScript no backend e frontend.
4. Use migrations versionadas. Nunca altere o banco de produção manualmente.
5. Não coloque letras, cifras extensas, PDFs ou imagens binárias no PostgreSQL. Armazene arquivos no DigitalOcean Spaces e metadados/identificadores no banco.
6. Não exponha credenciais ou URLs privadas de Spaces no frontend.
7. Não publique conteúdo sem estado editorial e verificação de direitos.
8. Não presuma que uma letra encontrada na internet pode ser reproduzida. Letras, partituras e arranjos podem estar protegidos por direitos autorais. Implemente fluxo de licenciamento, autorização, domínio público ou remoção mediante solicitação válida. Consulte assessoria jurídica para o modelo brasileiro.
9. Não invente conteúdo musical, créditos, autores, datas, tonalidades ou direitos. Marque dados desconhecidos como desconhecidos.
10. Toda funcionalidade deve ter testes automatizados proporcionais ao risco.
11. API REST e MCP devem reutilizar os mesmos serviços de domínio; não duplique regras de negócio.
12. Não introduza microsserviços, Kubernetes ou infraestrutura complexa sem requisito mensurável.
13. A interface deve ser mobile-first, acessível, rápida e utilizável em conexões lentas.
14. Todas as operações administrativas devem exigir autorização explícita por papel/permissão.
15. Nunca exponha conteúdo offline de usuário diferente, nem misture cache autenticado entre contas.

## 3. Arquitetura de referência

### 3.1 Estrutura sugerida do repositório

```text
NOTARA/
  apps/
    api/
      src/
        app.ts
        server.ts
        config/
        modules/
          auth/
          users/
          catalog/
          artists/
          albums/
          songs/
          lyrics/
          chords/
          sheet-music/
          genres/
          search/
          favorites/
          playlists/
          offline/
          editorial/
          rights/
          api-keys/
          mcp/
        middleware/
        shared/
      prisma/
        schema.prisma
        migrations/
      tests/
    web/
      src/
        app/
        components/
        features/
          home/
          search/
          songs/
          artists/
          albums/
          lyrics/
          chords/
          sheet-music/
          library/
          account/
          admin/
        hooks/
        lib/
        styles/
        pwa/
      public/
  packages/
    contracts/
    ui/
    config/
  docs/
    architecture/
    api/
    mcp/
    data-model/
    operations/
  infra/
  .env.example
  package.json
  README.md
```

Pode-se usar npm workspaces ou pnpm workspaces. Mantenha dependências compartilhadas em `packages/contracts` quando isso reduzir divergência de tipos, sem acoplar frontend ao código privado do backend.

### 3.2 Servidor único

O Node/Express deve servir:

- Rotas REST em `/api/v1`.
- Endpoint MCP em rota própria, por exemplo `/mcp`, usando transporte HTTP compatível com a versão atual do SDK.
- Arquivos estáticos do build React.
- Fallback de SPA para rotas do frontend.

Em produção, o servidor Express entrega `apps/web/dist`. Em desenvolvimento, Vite pode executar separado com proxy para `/api`. Não tente servir o diretório de código-fonte React diretamente.

Ordem recomendada de middlewares:
1. Segurança HTTP (Helmet).
2. CORS restrito por configuração.
3. Parsing e limite de tamanho de JSON.
4. Request ID e logs estruturados.
5. Rate limiting.
6. Rotas `/api/v1`.
7. Endpoint MCP com autenticação e autorização apropriadas.
8. Arquivos estáticos do frontend.
9. Fallback SPA para requisições HTML.
10. Handler central de erros.

Health checks:
- `GET /health/live`: processo ativo.
- `GET /health/ready`: banco e dependências essenciais disponíveis.
Não exponha segredos nem detalhes internos nos health checks públicos.

## 4. Modelo de domínio e banco de dados

Use PostgreSQL. IDs UUID, datas em UTC, `created_at` e `updated_at` em entidades mutáveis. Use constraints e índices no banco, além de validação na aplicação.

### 4.1 Entidades principais

#### users
- id
- name
- email (único, normalizado)
- password_hash (se autenticação local for usada)
- status: active, suspended, pending
- created_at, updated_at, last_login_at

#### roles e user_roles
Papéis sugeridos: `user`, `editor`, `reviewer`, `admin`, `api_developer`. Prefira permissões explícitas no backend em vez de confiar em papel enviado pelo cliente.

#### artists
- id
- name
- slug (único)
- bio
- country_code
- formed_year (opcional)
- disbanded_year (opcional)
- image_asset_id (opcional)
- status editorial

Suporte a artistas solo, bandas, grupos, intérpretes e projetos musicais. Se necessário, diferencie por `artist_type`.

#### artist_aliases
- id
- artist_id
- alias
- normalized_alias

Permite busca por nome artístico, grafias alternativas e nomes anteriores.

#### albums
- id
- title
- slug
- release_date (opcional)
- cover_asset_id
- label
- album_type: album, EP, single, compilation, live, soundtrack
- status editorial

#### album_tracks
- id
- album_id
- song_id
- track_number
- disc_number
- UNIQUE(album_id, disc_number, track_number)

#### songs
- id
- title
- slug
- duration_seconds
- original_language
- release_date (opcional)
- is_instrumental
- primary_artist_id (quando aplicável)
- status editorial
- published_at

Não coloque todos os artistas em um único campo textual.

#### song_artists
- song_id
- artist_id
- role: primary, featured, performer, band, remixer
- billing_order

#### song_credits
- id
- song_id
- person_name ou person_id (evolução futura)
- role: composer, lyricist, arranger, producer, translator, publisher
- notes

Uma música pode ter vários compositores e letristas.

#### genres e song_genres
Gêneros normalizados em tabela própria, com relação N:N. Permita subgêneros com `parent_id`.

### 4.2 Letras (lyrics)

#### lyrics
- id
- song_id
- title (opcional, para versão/identificação)
- language_code
- version_label
- content_asset_id
- plain_text_search (opcional, somente se permitido pelos direitos e política de armazenamento)
- source_name
- source_url
- rights_status: unknown, pending, licensed, authorized, public_domain, user_submitted, rejected, takedown
- rights_holder
- license_reference
- license_expires_at
- editorial_status: draft, review, approved, published, rejected, archived
- version_number
- created_by, reviewed_by, published_by
- published_at

O arquivo principal pode ser TXT/JSON/HTML sanitizado no Spaces. O banco guarda apenas a referência do asset e metadados. `plain_text_search` é opcional e só pode ser preenchido quando o contrato/licença permitir indexação e armazenamento. Não usar scraping de letras como fonte automática sem autorização.

#### lyric_sections (opcional para evolução)
Se a letra precisar ser estruturada em versos, refrão, ponte e introdução, use:
- id
- lyric_id
- section_order
- section_type: verse, chorus, bridge, intro, outro, pre_chorus, instrumental, other
- content ou asset segmentado

Comece com documento JSON versionado se não houver necessidade de consultas por seção. Evite duplicar conteúdo integral sem necessidade.

### 4.3 Cifras

Não trate cifra como apenas uma imagem. O diferencial é armazenar dados estruturados para transposição e renderização responsiva.

#### chord_sheets
- id
- song_id
- title
- instrument: guitar, ukulele, piano, cavaquinho, bass, other
- tuning (ex.: E A D G B E)
- original_key
- capo_fret
- difficulty: beginner, intermediate, advanced, unknown
- content_asset_id (opcional)
- rights_status
- editorial_status
- version_number
- created_by, reviewed_by, published_at

#### chord_sheet_sections (se o conteúdo for segmentado)
- id
- chord_sheet_id
- section_order
- section_type
- content_asset_id ou estrutura JSON

#### chord_events (opcional, para cifra avançada)
- id
- chord_sheet_id
- position_index
- lyric_text
- chord_symbol
- measure_number (opcional)
- beat_position (opcional)

Defina um formato canônico de cifra, por exemplo JSON com blocos e linhas contendo segmentos de texto e acordes. Exemplo conceitual:

```json
{
  "schemaVersion": 1,
  "instrument": "guitar",
  "key": "G",
  "capo": 0,
  "sections": [
    {
      "type": "verse",
      "lines": [
        {
          "segments": [
            { "text": "Texto da linha " },
            { "chord": "G", "text": "cantado" }
          ]
        }
      ]
    }
  ]
}
```

O conteúdo acima é apenas um exemplo estrutural, não uma letra real. A renderização deve preservar o alinhamento dos acordes em telas pequenas, com modo de rolagem e controles de tamanho da fonte.

A transposição deve ser uma operação de domínio testada, não uma substituição textual ingênua. Considere sustenidos/bemóis, tonalidades equivalentes, acordes com baixo, extensões, diminutos, aumentados e afinações alternativas.

### 4.4 Partituras

#### sheet_music
- id
- song_id
- title
- instrument_or_ensemble
- arrangement_type: solo, duet, choir, band, orchestral, other
- difficulty
- key_signature
- time_signature
- tempo_bpm (opcional)
- pages_count
- notation_format: pdf, png, jpg, webp, musicxml, other
- asset_id
- preview_asset_id (opcional)
- rights_status
- editorial_status
- version_number
- created_by, reviewed_by, published_at

Armazene PDF/imagens no Spaces. Considere MusicXML como formato estruturado futuro para edição, transposição e renderização. Não assuma que uma imagem de partitura é editável.

### 4.5 Arquivos e DigitalOcean Spaces

#### assets
- id
- storage_provider: digitalocean_spaces
- bucket
- object_key
- original_filename
- mime_type
- size_bytes
- checksum_sha256
- visibility: public, private
- status: uploading, ready, failed, deleted
- created_by
- created_at

#### asset_variants
- id
- asset_id
- variant_name: thumbnail, preview, optimized, original
- object_key
- mime_type
- size_bytes
- width, height (quando aplicável)

Guarde `object_key`, não dependa de uma URL pública permanente. Gere URL a partir da configuração do bucket/CDN. Para arquivos privados, gere URLs assinadas com validade curta. O frontend nunca recebe Access Key ou Secret Key.

Regras de upload:
- Upload autorizado por endpoint que cria URL pré-assinada ou por backend streaming.
- Validar MIME real, extensão, tamanho e checksum.
- Limitar tipos permitidos por categoria.
- Usar nomes aleatórios/UUID no object key; nunca confiar no nome recebido.
- Fazer varredura de malware quando aplicável.
- Não aceitar HTML/JS executável como conteúdo servido do mesmo domínio.
- Configurar CORS do bucket estritamente.
- Implementar limpeza de uploads órfãos e exclusão lógica.
- Manter política de backup e lifecycle.

### 4.6 Direitos autorais e moderação

Crie trilha auditável de:
- Fonte e titular informado.
- Base de autorização/licença.
- Escopo territorial e temporal.
- Tipos de uso permitidos (exibição, download, API, offline, impressão).
- Data de expiração.
- Quem cadastrou, revisou e publicou.
- Solicitações de correção, contestação ou remoção.

A publicação deve falhar se `rights_status` não for um estado autorizado para aquele uso. A permissão para exibição no site não implica automaticamente permissão para download, API ou cache offline. O sistema deve avaliar permissões por canal/uso.

Não copie letras completas de sites concorrentes. Não presuma que a cifra/arranjo criado por terceiro é livre de direitos.

### 4.7 Favoritos, playlists e offline

#### favorites
- user_id
- song_id
- created_at
- UNIQUE(user_id, song_id)

#### playlists
- id
- user_id
- name
- description
- visibility
- created_at, updated_at

#### playlist_items
- playlist_id
- song_id
- position

#### offline_entitlements (opcional)
Registre se o usuário tem direito de manter determinado conteúdo offline e até quando, se houver restrição contratual.

#### api_keys
- id
- user_id ou customer_id
- name
- key_prefix
- key_hash
- scopes
- status
- expires_at
- last_used_at
- created_at

A chave completa só é exibida uma vez na criação; armazene hash seguro, nunca o segredo em texto puro.

#### audit_logs
Registre ações editoriais, alterações de direitos, publicação, remoção, criação/revogação de API keys e operações administrativas.

### 4.8 Índices e busca

Criar índices para:
- `songs.slug`, `artists.slug`, `albums.slug`.
- `songs.title` normalizado.
- `artist_aliases.normalized_alias`.
- Relações por `song_id`, `artist_id`, `album_id`.
- Estados editoriais e datas de publicação.
- Busca textual autorizada de letras, se permitida.

Use `unaccent`, `pg_trgm` e Full Text Search quando disponíveis. Busca deve tolerar acentos e pequenas variações: “voce”/“você”. Considere ranking por correspondência exata, prefixo, trigram, popularidade e relevância editorial. Não exponha conteúdo não publicado.

## 5. API REST pública

Prefixo obrigatório: `/api/v1`.

### 5.1 Endpoints iniciais

#### Catálogo
- `GET /api/v1/search?q=...&type=song,artist,album`
- `GET /api/v1/songs`
- `GET /api/v1/songs/:slug`
- `GET /api/v1/songs/:id/lyrics`
- `GET /api/v1/songs/:id/chords`
- `GET /api/v1/songs/:id/sheet-music`
- `GET /api/v1/artists`
- `GET /api/v1/artists/:slug`
- `GET /api/v1/artists/:id/songs`
- `GET /api/v1/albums/:slug`
- `GET /api/v1/genres`

#### Usuário
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/me`
- `GET /api/v1/me/favorites`
- `PUT /api/v1/me/favorites/:songId`
- `DELETE /api/v1/me/favorites/:songId`
- `GET /api/v1/me/playlists`
- `POST /api/v1/me/playlists`

#### Offline
- `GET /api/v1/me/offline/manifest`
- `POST /api/v1/me/offline/authorize`
- `DELETE /api/v1/me/offline/:itemId`

#### Desenvolvedores
- `GET /api/v1/developer/usage`
- `GET /api/v1/developer/keys`
- `POST /api/v1/developer/keys`
- `DELETE /api/v1/developer/keys/:id`

#### Editorial/Admin
Rotas protegidas para CRUD de artistas, músicas, letras, cifras, partituras, assets, revisões, direitos e publicação. Separe rotas administrativas das públicas.

### 5.2 Contrato de resposta

Formato consistente:

```json
{
  "data": {},
  "meta": {
    "requestId": "uuid",
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 100
    }
  },
  "error": null
}
```

Em erro:

```json
{
  "data": null,
  "meta": { "requestId": "uuid" },
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Parâmetros inválidos",
    "details": []
  }
}
```

Use status HTTP corretos. Paginação com limite máximo. Para catálogos extensos, prefira cursor pagination. Não retorne stack trace ao cliente.

### 5.3 API para parceiros

- API keys com hash, escopos, expiração e revogação.
- Rate limit por chave/cliente e IP.
- Quotas e contagem de consumo por endpoint.
- `X-Request-Id` e logs de auditoria.
- Versionamento `/v1`; mudanças incompatíveis em `/v2`.
- OpenAPI 3.1 gerado e publicado.
- Exemplos em cURL, JavaScript/TypeScript e Python.
- Sandbox ou ambiente de homologação.
- Webhooks somente quando existir caso de uso definido.
- Não disponibilizar conteúdo protegido a parceiros sem licença explícita para API.

## 6. Servidor MCP

Implemente um servidor MCP em TypeScript usando o SDK oficial e a versão estável compatível no momento do desenvolvimento. Consulte a documentação oficial atual do SDK; não invente métodos nem transporte. O MCP deve reutilizar serviços do domínio e políticas de acesso da API.

### 6.1 Tools sugeridas

Tools somente de leitura no primeiro release:
- `search_songs`: buscar músicas por título, artista ou trecho permitido.
- `get_song`: metadados completos de uma música.
- `get_artist`: detalhes de artista.
- `list_artist_songs`: músicas de um artista.
- `get_lyrics`: obter letra quando a licença permitir aquele cliente/uso.
- `list_chord_sheets`: listar cifras por instrumento/versão.
- `get_chord_sheet`: obter cifra estruturada autorizada.
- `list_sheet_music`: listar partituras disponíveis.
- `get_sheet_music_metadata`: metadados e link temporário autorizado.
- `list_genres`: gêneros musicais.

Não crie tools que retornem links privados permanentes. Gere URLs assinadas curtas quando autorizado.

### 6.2 Resources e prompts

Resources opcionais:
- `NOTARA://song/{id}`
- `NOTARA://artist/{id}`
- `NOTARA://catalog/genres`

Prompts podem orientar agentes a pesquisar catálogo e comparar versões, mas não devem induzir reprodução de conteúdo não autorizado.

### 6.3 Segurança MCP

- Autenticação apropriada ao transporte e ao tipo de cliente.
- Escopos por tool.
- Limites de chamadas e tamanho de resposta.
- Validação Zod de todos os inputs.
- Sanitização de texto.
- Auditoria e rate limiting.
- Nunca tratar argumentos do MCP como confiáveis.
- Não oferecer escrita/publicação de conteúdo pelo MCP no primeiro release.
- Documentar quais dados cada tool pode revelar.

## 7. Frontend e experiência visual

### 7.1 Direção visual

Marca: **NOTARA**. Interface premium, musical, simples e rápida.

O tema escuro deve usar como referência conceitual a experiência do Spotify: fundo profundo, superfícies em camadas, contraste forte, acentos verdes e navegação clara. Não copie logotipo, ícones, componentes proprietários ou identidade visual exata.

#### Tema escuro
- Background principal: `#121212`
- Superfície: `#181818`
- Superfície elevada: `#242424`
- Borda: `#303030`
- Texto principal: `#FFFFFF`
- Texto secundário: `#B3B3B3`
- Cor de ação: `#1ED760`
- Ação hover: `#1DB954`
- Foco acessível: `#8BE9A8`

#### Tema claro
- Background principal: `#F7F8FA`
- Superfície: `#FFFFFF`
- Superfície elevada: `#EEF2F5`
- Borda: `#DCE2E8`
- Texto principal: `#17212B`
- Texto secundário: `#596675`
- Cor de ação: `#087F5B`
- Ação hover: `#066B4D`
- Foco acessível: `#0B8F68`

Verifique contraste WCAG AA, especialmente texto secundário, botões e estados desabilitados. Não use verde como único indicador de estado.

### 7.2 Switch de tema

- Alternância claro/escuro no cabeçalho e nas configurações.
- Terceira opção “seguir sistema” é recomendada.
- Persistir preferência em localStorage.
- Na primeira visita, respeitar `prefers-color-scheme`.
- Evitar flash de tema incorreto na inicialização.
- Usar tokens CSS, não cores espalhadas pelos componentes.
- Garantir que player, cifra, modal, menu e painel admin respeitem ambos os temas.

### 7.3 Mobile-first

Priorizar:
- Navegação inferior no mobile para Início, Buscar, Biblioteca e Perfil.
- Cabeçalho compacto.
- Busca sempre acessível.
- Área de toque de pelo menos 44x44 CSS px.
- Tipografia escalável e leitura confortável.
- Player e controles sem bloquear conteúdo.
- Cifra com fonte ajustável e rolagem.
- Partitura com zoom, paginação e modo tela cheia.
- Layout desktop com sidebar e conteúdo central.
- Não depender de hover.

### 7.4 Páginas essenciais

1. Home: busca, destaques editoriais, artistas e músicas populares.
2. Busca: resultados agrupados por música, artista, álbum.
3. Página da música: título, artista, álbum, créditos e abas Letras, Cifras, Partituras.
4. Página do artista: biografia, discografia e músicas.
5. Página do álbum: capa, faixas e artistas.
6. Biblioteca: favoritos, playlists e itens offline.
7. Conta: perfil, preferências e dispositivos.
8. Desenvolvedores: documentação, API keys, consumo e exemplos.
9. Admin/editorial: cadastro, revisão, direitos e publicação.

### 7.5 Acessibilidade

- HTML semântico.
- Navegação por teclado.
- Foco visível.
- Labels e mensagens de erro acessíveis.
- `aria-label` em controles sem texto.
- Respeitar `prefers-reduced-motion`.
- Contraste WCAG AA.
- Testes com axe ou ferramenta equivalente.

## 8. PWA e modo offline

A PWA deve permitir que o usuário salve músicas para consulta offline, mas apenas conteúdo com permissão contratual para armazenamento local.

### 8.1 Tecnologias

- Vite PWA / Workbox ou solução mantida equivalente.
- Service Worker para app shell e recursos estáticos.
- IndexedDB com Dexie para conteúdo musical.
- Cache Storage para assets públicos apropriados.
- Manifest com nome, ícones, cores e `display: standalone`.

### 8.2 Estratégia de cache

- App shell: precache.
- JS/CSS/fontes: cache-first com versionamento.
- APIs públicas de catálogo: network-first ou stale-while-revalidate, com TTL curto e regras claras.
- Conteúdo salvo explicitamente: IndexedDB.
- PDF/imagens de partituras: baixar apenas após ação do usuário e quando permitido.
- Nunca cachear respostas privadas de autenticação, tokens ou dados de outra conta.
- Não cachear indiscriminadamente todas as letras consultadas.

### 8.3 Fluxo “Salvar offline”

1. Usuário toca em “Salvar offline”.
2. Frontend consulta elegibilidade do conteúdo.
3. API retorna manifesto de conteúdo e permissões.
4. Frontend baixa letra/cifra autorizada.
5. Valida tamanho e checksum.
6. Persiste no IndexedDB.
7. Atualiza estado visual e data da última sincronização.
8. Ao ficar online, sincroniza metadados e verifica se o conteúdo ainda pode permanecer armazenado.
9. Se a licença expirar ou houver remoção válida, aplicar a política contratual e remover o conteúdo offline quando necessário.

### 8.4 Gestão offline

- Mostrar espaço utilizado.
- Permitir remover item individual e limpar todos.
- Indicar “disponível offline”, “aguardando download” e “falha”.
- Controlar downloads simultâneos.
- Retomar ou reiniciar downloads interrompidos.
- Tratar falta de espaço.
- Não prometer offline para conteúdo cuja licença não permita.
- Se houver conta, separar dados por usuário e limpar dados sensíveis no logout conforme política de produto.

### 8.5 Testes PWA

- Instalação e manifest.
- Primeiro acesso online.
- Reabertura offline.
- Música salva disponível sem rede.
- Música não salva mostrando estado apropriado.
- Atualização do Service Worker.
- Limpeza de cache.
- Mudança de conta sem vazamento de dados.
- Expiração/revogação de direitos.

## 9. Segurança, privacidade e confiabilidade

- Helmet e política CSP adequada.
- CORS por allowlist.
- Rate limit para login, busca, API e MCP.
- Senhas com Argon2id ou bcrypt com parâmetros atuais.
- Refresh token rotativo e revogável.
- Cookies HttpOnly/Secure/SameSite se usar sessão por cookie.
- Proteção CSRF quando aplicável.
- Validação de payload com Zod.
- Prisma com queries parametrizadas.
- Controle de acesso por recurso e ação.
- Proteção contra IDOR: usuário só acessa seus próprios favoritos/playlists.
- Segredos apenas em variáveis de ambiente/secret manager.
- Logs sem tokens, senhas ou letras protegidas desnecessariamente.
- Backups automatizados e teste de restauração.
- Política de retenção e exclusão de dados pessoais.
- Adequação à LGPD, com política de privacidade, base legal, canal de atendimento e gestão de solicitações.
- Monitoramento de erros, latência, consumo de Spaces e uso de API.

## 10. Observabilidade e operação

- Logs estruturados JSON com request ID.
- Métricas de latência, erro, throughput e uso por endpoint.
- Métricas de busca sem registrar conteúdo sensível desnecessário.
- Alertas para falhas de banco, Spaces, crescimento de erros e consumo anormal.
- Endpoint de readiness.
- Graceful shutdown.
- Processo de migration em deploy controlado.
- Backup diário do PostgreSQL e teste periódico de restore.
- Versionamento e lifecycle dos objetos no Spaces conforme custo e necessidade.
- CDN para assets públicos quando fizer sentido.

## 11. SEO e descoberta nacional

- SSR ou pré-renderização para páginas públicas indexáveis, se a arquitetura React SPA não entregar SEO suficiente.
- URLs canônicas legíveis: `/musica/{slug}`, `/artista/{slug}`, `/album/{slug}`.
- Title e meta description únicos.
- Open Graph.
- Sitemap XML segmentado.
- Robots.txt.
- Dados estruturados Schema.org adequados (MusicRecording, MusicGroup, Person, MusicAlbum quando aplicável).
- Breadcrumbs.
- Links internos entre música, artista, álbum e compositor.
- Páginas de conteúdo só devem ser indexadas quando publicadas e com direitos válidos.
- Não criar páginas vazias ou duplicadas para capturar buscas.
- Não usar letras completas em snippets/metadados sem autorização.

## 12. Testes e qualidade

### Backend
- Unit tests para regras de domínio.
- Integration tests com PostgreSQL de teste.
- Testes de autorização e escopos.
- Testes de upload e validação de arquivos.
- Testes de direitos e publicação.
- Testes de API e paginação.
- Testes de rate limit e API key.
- Testes MCP para tools, schema e autorização.

### Frontend
- Component tests.
- Fluxos Playwright: busca, página de música, tema, login, favoritos, offline.
- Testes de responsividade em larguras comuns.
- Testes de acessibilidade.
- Testes de estado vazio, erro e loading.

### Critérios mínimos
- TypeScript strict.
- ESLint e formatter.
- Build reproduzível.
- Nenhum segredo no repositório.
- Migrations executadas em ambiente limpo.
- Testes críticos no pipeline CI.
- OpenAPI atualizado.
- Documentação de instalação e deploy atualizada.

## 13. Plano de implementação por fases

### Fase 0 — Descoberta e fundação
- Inspecionar repositório.
- Criar ADRs das decisões importantes.
- Configurar monorepo/workspaces.
- Configurar TypeScript, lint, formatter e testes.
- Configurar PostgreSQL, Prisma e primeira migration.
- Criar `.env.example` e README.

**Saída:** projeto executável localmente e arquitetura documentada.

### Fase 1 — Catálogo e painel editorial mínimo
- Artistas, álbuns, músicas, gêneros e créditos.
- Assets e integração Spaces.
- Fluxo draft → review → approved → published.
- Controle inicial de direitos.
- CRUD administrativo protegido.

**Saída:** equipe autorizada consegue cadastrar e publicar metadados e arquivos licenciados.

### Fase 2 — Experiência pública
- Home, busca, artista, álbum e página da música.
- Tema claro/escuro.
- Responsividade.
- SEO básico.
- Acessibilidade.

**Saída:** catálogo público navegável e rápido.

### Fase 3 — Letras e cifras
- Versionamento de letras.
- Renderização de letras.
- Formato estruturado de cifras.
- Transposição e seleção de instrumento.
- Favoritos e biblioteca.

**Saída:** consulta de conteúdo musical com boa experiência mobile.

### Fase 4 — Partituras
- Cadastro e upload de PDF/imagens.
- Preview protegido.
- Visualizador responsivo com zoom.
- Controle de permissões de visualização/download.

**Saída:** partituras disponíveis conforme direitos.

### Fase 5 — PWA offline
- Manifest e Service Worker.
- IndexedDB.
- Salvar/remover conteúdo offline.
- Sincronização e controle de espaço.
- Regras de expiração e direitos.

**Saída:** usuário consegue consultar conteúdo elegível sem conexão.

### Fase 6 — API para desenvolvedores
- API REST v1.
- API keys e escopos.
- Quotas e métricas.
- OpenAPI e documentação.
- Exemplos de integração.

**Saída:** parceiros conseguem integrar e medir uso.

### Fase 7 — MCP
- Servidor MCP.
- Tools de consulta.
- Autenticação e escopos.
- Testes com clientes MCP compatíveis.
- Documentação de conexão.

**Saída:** agentes de IA consultam o catálogo de forma controlada.

### Fase 8 — Escala e otimização
- Medir gargalos reais.
- Otimizar consultas e índices.
- Cache seletivo.
- CDN.
- Busca mais sofisticada.
- Testes de carga.
- Monitoramento e alertas.

**Saída:** expansão baseada em métricas, sem complexidade prematura.

## 14. Critérios de aceite do produto

O release inicial só pode ser considerado pronto quando:

- [ ] Usuário consegue pesquisar música e artista.
- [ ] Páginas públicas apresentam metadados consistentes.
- [ ] Tema claro e escuro funcionam e persistem.
- [ ] Interface funciona em celular, tablet e desktop.
- [ ] Letras e cifras são exibidas apenas quando autorizadas.
- [ ] Arquivos são armazenados no Spaces e o banco guarda metadados/object key.
- [ ] Painel editorial controla revisão e publicação.
- [ ] API REST possui OpenAPI e autenticação apropriada.
- [ ] MCP expõe tools documentadas e protegidas.
- [ ] Usuário salva e remove conteúdo offline elegível.
- [ ] A PWA abre offline e informa claramente o que está disponível.
- [ ] Testes automatizados cobrem fluxos críticos.
- [ ] Backup, logs, health checks e documentação de deploy existem.
- [ ] Não há segredos ou conteúdo não autorizado no repositório.

## 15. Como o Claude Code deve trabalhar

Ao receber uma tarefa:

1. Leia este arquivo integralmente.
2. Inspecione o código e identifique o módulo afetado.
3. Escreva um plano curto com arquivos que serão criados/alterados.
4. Identifique impacto em schema, API, MCP, PWA e direitos autorais.
5. Implemente em mudanças pequenas e coesas.
6. Crie/atualize migrations quando necessário.
7. Escreva testes antes ou junto da implementação.
8. Execute lint, typecheck, testes e build relevantes.
9. Atualize OpenAPI e documentação.
10. Informe o que foi feito, comandos executados, resultados e limitações.

Não declare uma etapa concluída se os testes correspondentes não foram executados. Se um serviço externo não estiver configurado, crie uma interface/adapter e testes com mock, documentando o que falta para integração real.

## 16. Primeira tarefa recomendada para o agente

Comece apenas pela Fase 0 e apresente:
- Diagnóstico do repositório.
- Diagrama de módulos.
- Modelo ER inicial.
- ADRs para banco, armazenamento, autenticação, REST/MCP e PWA.
- Estrutura de pastas.
- Plano de execução com tarefas pequenas.

Não implemente todas as fases em uma única execução. Aguarde validação do plano antes de iniciar funcionalidades de catálogo.
