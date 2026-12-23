# NOTARA — CLAUDE.md

Instruções de trabalho do projeto. A especificação completa do produto está em [SKILL.md](SKILL.md) (ler antes de qualquer tarefa).
Este arquivo registra **decisões e o plano de ingestão do dump** (dados iniciais do catálogo).

## 1. Contexto e arquivos

| Item | Local | Observação |
|---|---|---|
| Spec do produto | `SKILL.md` | Fases 0–8, regras de direitos, Spaces, API, MCP, PWA |
| Dump de dados | `dump/lrclib-db-dump-20261119T035719Z.sqlite3.gz` | SQLite do LRCLIB, **64,3 GB** compactado |
| Credenciais Spaces | `server/.env` | `DO_SPACES_KEY/SECRET/NAME/REGION/ENDPOINT/URL` (região `nyc3`). **Nunca** commitar, logar ou ecoar. |
| Template de env | `server/.env.example` | Vazio — preencher só com nomes das variáveis (sem valores) |

Segredos: criar `.gitignore` com `.env`, `dump/`, `work/` antes de qualquer `git init`.

## 2. Diagnóstico (feito em 2026-11-30)

- **Tamanho real do SQLite descompactado: ~340,7 GB** (83.181.960 páginas × 4096 B, lido do cabeçalho). O `gzip -l` mostra valor errado (limite de 32 bits).
- **Disco C: tem ~275 GB livres → NÃO cabe** descompactar inteiro. D: tem só 13 GB.
- Não dá para ler SQLite direto de um `.gz` (precisa de acesso aleatório). Opções em §4.
- Schema não inspecionado ainda (a página 1 é nó interior; precisa do arquivo completo). Schema **esperado** do LRCLIB, a confirmar na Etapa 1:
  - `tracks(id, name, name_lower, artist_name, artist_name_lower, album_name, album_name_lower, duration, last_lyrics_id, created_at, updated_at)`
  - `lyrics(id, plain_lyrics, synced_lyrics, has_plain_lyrics, has_synced_lyrics, instrumental, source, track_id, created_at, updated_at)`
  - Provavelmente há também tabelas FTS/índices que explicam os 340 GB — **o staging descarta tudo que não for necessário**.
- O bucket `nebulaorion` parece compartilhado com outros projetos → **tudo do NOTARA fica sob o prefixo `notara/`**. Confirmar se o bucket é público ou privado (usar ACL `private` por padrão em todos os objetos).

## 3. Decisões de arquitetura

**D1 — Spaces primeiro, API depois.** Um script de ingestão (não a API) move/organiza os dados no Spaces e gera um **manifest**. A API apenas lê o manifest e registra/indexa no MongoDB. Assim a API nunca toca binários/letras e o upload é retomável e independente.

**D2 — RESOLVIDO (2026-12-01): PostgreSQL.** O usuário confirmou Postgres (SKILL.md §4); MongoDB descartado. Histórico abaixo.

(Texto original, superado:) **D2 — MongoDB (pedido do usuário) em vez de PostgreSQL (SKILL.md §4).** Divergência consciente: SKILL.md prevê PostgreSQL/Prisma. Adotamos MongoDB para a ingestão; o modelo de domínio do SKILL.md (artists, albums, songs, lyrics, assets, rights) é mantido como coleções. **Confirmar com o usuário se MongoDB substitui PostgreSQL em todo o projeto** (afeta Prisma, migrations, busca `pg_trgm/unaccent`). Busca sem acento: campos `*_norm` + índices de texto / Atlas Search.

**D3 — Letras no Spaces, nunca no MongoDB** (SKILL.md regra 5). Mongo guarda metadados + `object_key` + checksum. `plain_text_search` fica **vazio** até haver licença.

**D4 — Direitos: tudo entra como `rights_status: "unknown"`, `editorial_status: "draft"`, bucket/objetos privados.** Dados do LRCLIB são contribuições de usuários e letras podem ser protegidas por direitos autorais (SKILL.md regras 7–8). Nada é publicado/servido sem revisão. Gravar `source_name: "lrclib"` e o ID original para rastreabilidade e remoção.

**D5 — Chaves de objeto determinísticas e content-addressed**, idempotentes (reexecutar não duplica):
```
notara/lyrics/v1/{sha256[0:2]}/{sha256[2:4]}/{sha256}.json.gz   # {schemaVersion,plain,synced,instrumental}
notara/manifests/{runId}/part-0001.ndjson.gz                    # manifest da execução
notara/_test/...                                                # só testes (lifecycle de expiração)
```
Letras idênticas deduplicam pelo hash. Rights/takedown por objeto continua possível (um objeto por letra; ver D6).

**D6 — Um objeto por letra (não pacotes).** Simples para URL assinada, offline/PWA e takedown. Custo: milhões de PUTs → throttle ~100 req/s (limite do Spaces ~750 req/s por bucket). **Revisar na Etapa 1** depois de contar linhas: se >30 M objetos, avaliar pacotes de ~64 MB com índice de offsets.

**D7 — Stack do script:** Node 22 + TypeScript (alinhado ao SKILL.md), `better-sqlite3` (leitura), `@aws-sdk/client-s3` + `@aws-sdk/lib-storage` (S3-compatível), `zod`, `p-limit`. Código em `server/scripts/ingest/`. Checkpoint em SQLite local (`work/ingest-state.sqlite`).

## 3.1 Status de implementação (2026-12-02)

- **Postgres:** migrations `001`–`003` em `server/migrations/`. Letras **não** ficam mais no banco: `lyrics` guarda `content_key`/`content_url`/`content_sha256` (link ao objeto no Spaces).
- **Admin:** usuário `ADMIN_EMAIL` / `ADMIN_PASSWORD` (variáveis de ambiente, nunca no git) é criado/atualizado **no boot** (`ensureAdminUser`, idempotente), com hash `scrypt`. O painel `/admin` usa Basic Auth contra esse usuário.
- **Spaces:** adapter `server/src/storage/spaces.ts` validado (put/head/get/delete em `notara/_test/`). Piloto **Legião Urbana**: 20 letras em `notara/_test/lyrics/v1/…` + manifesto (`notara/_test/manifests/…`), reexecução = 20 puladas.
- **Pendente (bloqueio):** o banco `notara` **não existe** no Postgres local e o usuário `admin` não é superusuário. Um superusuário precisa criar: `CREATE DATABASE notara OWNER admin;`. Depois: `npm run migrate` e `npm run register:manifest -- ../work/manifests/legiao-urbana.ndjson`.
- **Testes:** `npm test` (unitários); validação de ponta a ponta feita em Postgres 16 descartável (Docker) — rotas, download, foto, cadastro, auth.
- **Próximo:** aprovação do usuário antes de ingerir mais artistas (regra do GUIA §4).

## 3.2 Cobrança da API e área do desenvolvedor (2026-12-03)

- **Modelo**: a NOTARA vende **acesso à API**, não a base. 1 crédito = 1 requisição bem-sucedida. Pacotes Pix fixos:
  R$ 50,00 = 50.000 créditos; R$ 100,00 = 100.000 (`server/src/config/billing.ts`). Cliente nunca envia preço nem quantidade.
- **Débito/estorno**: `server/src/middleware/api-v1.ts` debita antes do handler e estorna se a resposta for >= 400 ou se o cliente
  desistir. 401 (sem chave válida) não é registrado; 402/429 são registrados com cobrança 0 (aparecem no painel).
- **Limite**: 1.000 req/min por chave (`API_RATE_LIMIT_PER_MIN`), janela deslizante **em memória** (instância única do pm2).
- **Rotas**: API pública = `/api/v1` (sempre com chave; só leitura; fonte da documentação em `api/spec.ts`, página `/docs`).
  Endpoints do site = `/dados/*` (sem chave, sem cobrança). **Nunca** colocar rota de site em `/api/...`.
- **Pagamentos**: `services/payments.ts` + `services/abacatepay.ts` (portados do SONORA). Trava `credited=false` numa
  transação Postgres; webhook em `/webhooks/abacatepay?webhookSecret=…` com HMAC da chave pública. Subpagamento não credita.
- **Admin**: `/admin/usuarios` (lista, cadastro, suspender, revogar chaves, **ajuste de créditos com motivo obrigatório** —
  é o fallback quando o gateway não confirma o Pix) e `/admin/pagamentos` (consultar no gateway).
- **Chaves**: `nt_…`, máx. 5 ativas por conta, só o SHA-256 no banco. Suspensa a conta, nenhuma chave funciona.
- **Conteúdo**: letras só saem com `editorial_status = 'published'` (gate existente). Enquanto o acervo estiver em rascunho,
  a API responde 404 `lyrics_not_found` para letras — isso é o gate de direitos funcionando, não bug.
- **Textos legais** (`/termos`, `/privacidade`, versão `TERMS_VERSION`): redigidos **sem revisão jurídica**. Revisar com advogado
  antes de divulgar (arrependimento CDC art. 49, LGPD, foro, contato `CONTACT_EMAIL`).
- **Testes**: `npm test` (unitários) e `TEST_DATABASE_URL=… npm run test:integration` (cadastro → chave → Pix com gateway falso
  e webhook assinado → débito/estorno → admin). Nunca apontar para o banco de desenvolvimento.

## 4. Problema do disco — escolher UMA opção (decisão pendente)

| Opção | Como | Prós/contras |
|---|---|---|
| **A. Liberar espaço (recomendada)** | Liberar ≥ ~370 GB livres no C: (ou plugar HD/SSD externo ≥ 500 GB), `gzip -dc` para `work/lrclib.sqlite3` | Simples, offline. Descompressão de 64 GB leva ~1–2 h. Apagar o `.sqlite3` após o staging. |
| B. Droplet DigitalOcean nyc3 + volume 500 GB | Subir o `.gz` (64 GB) ao Spaces/droplet, processar lá | Upload ao Spaces é intra-datacenter (rápido) e sem egress; custo de droplet/volume; upload inicial de 64 GB depende da banda local. |
| C. Parser de páginas B-tree em streaming | Ler o `.gz` sequencialmente sem materializar | Sem disco, mas complexo e frágil (páginas de overflow das letras ficam fora de ordem). **Não recomendado.** |

## 5. Plano em etapas

> **MUDANÇA DE ESCOPO (2026-11-30):** **nenhuma ingestão agora** (nada de upload ao Spaces nem escrita no MongoDB). Primeiro: analisar o dump (somente leitura), montar um **catálogo** e selecionar **apenas os dados mais relevantes, dos artistas mais conhecidos**. As Etapas 2–8 abaixo ficam **congeladas** e serão reescritas para operar só sobre o subconjunto curado.

### Fase A — Análise e curadoria (ATUAL, somente leitura, local)

Descompactação em andamento: `work/lrclib.sqlite3` (status em `work/decompress.status`, `exit=0` = íntegro). Abrir sempre com `PRAGMA query_only=1`.

**A1. Inventário do banco** → `docs/data-model/lrclib-dump-report.md`
- Tabelas, colunas, índices, linhas e tamanho por tabela (`dbstat`); corrigir o schema esperado do §2.
- Qualidade: nulos, instrumentais, % com letra sincronizada, tamanho de letra, duplicatas, idiomas aparentes, anos/datas disponíveis.

**A2. Catálogo de artistas** (tabela de trabalho em `work/catalog.sqlite3`, derivada, pequena)
- Normalizar `artist_name` (minúsculas, sem acento, sem `feat./&/,`), agrupar grafias → artista canônico + aliases.
- Métricas por artista: nº de faixas distintas, nº de álbuns, nº de versões/duplicatas da mesma faixa, % com letra, % sincronizada.
- Detectar artistas brasileiros (foco do produto: catálogo musical nacional): idioma/vocabulário pt-BR, nomes conhecidos, cruzamento externo (A3).

**A3. DECIDIDO (2026-11-30): lista manual curada** = [500_cantores_bandas_mundiais_com_brasileiros.md](500_cantores_bandas_mundiais_com_brasileiros.md) (~500 artistas/bandas, internacionais + brasileiros; a numeração **não é ranking**). É a semente do recorte: casar cada nome da lista com `artist_name` do dump (normalizado + aliases), reportar não encontrados/ambíguos (ex.: homônimos, "The Beatles" vs "Beatles", solo vs banda) e usar as métricas internas só para ordenar faixas dentro de cada artista. Sem consulta a APIs externas.

*(Contexto original da decisão:)* o LRCLIB **não tem dado de popularidade**. Critérios candidatos (combinar):
1. Proxy interno: faixas distintas + versões duplicadas (mais versões = mais procurado) + álbuns.
2. Lista externa de referência (MusicBrainz/Wikidata/Spotify/Last.fm/Deezer) para ranquear — **decisão pendente do usuário** (fonte e se pode consultar APIs externas; não enviar dados do projeto a serviços externos sem aprovação).
3. Lista manual curada (ex.: top N artistas nacionais/internacionais) como semente.

**A4. Recorte** — gerar `docs/data-model/artist-shortlist.md` + CSV: Top N artistas (N a definir, ex. 500–2.000), com suas faixas principais (até K por artista, ex. 20–50), priorizando faixas com letra e dedup de versões. Estimar linhas/GB do recorte para dimensionar a futura ingestão.

**A5. Revisão com o usuário** → aprovar critérios, N, K e escopo antes de qualquer ingestão. Só então reescrever as Etapas 2–8 sobre o recorte (que será ordens de grandeza menor que os 340 GB), o que **elimina** o problema de disco/volume e pode dispensar pacotes (D6).

#### Resultados da Fase A até agora (2026-11-30)
- Descompactação OK (`exit=0`, 340.713.308.160 B). Dump aberto só leitura.
- **Schema real:** `tracks` (id, name/artist_name/album_name + `*_lower`, duration, last_lyrics_id, timestamps; UNIQUE(name_lower, artist_name_lower, album_name_lower, duration)), `lyrics` (plain_lyrics, synced_lyrics, `lyricsfile`, track_id, has_plain/has_synced/has_lyricsfile/has_word_sync, instrumental, source, timestamps), `flags` (529), `missing_tracks`, FTS5 `tracks_fts*`, tabelas `_litestream_*` (ignorar). Não há gênero, ano, popularidade nem país.
- **Volumes:** ~32 M linhas em `tracks` (max id 40,3 M), ~34 M em `lyrics`, ~1,84 M nomes de artista distintos (`artist_name_lower`; ex.: "zayn feat sia" é um "artista" próprio — featuring vem colado no nome).
- **Casamento com a lista dos 500** (`match.py`, normalização sem acento/pontuação, igualdade exata): **498 de 500 encontrados**; faltam `Parliament-Funkadelic` e `Tony Bellotto`. Total ≈ **5,04 M linhas de tracks** desses artistas (muitas duplicatas/versões). Mais volumosos: The Beatles 141 k, Elvis 122 k, Queen 93 k, Pink Floyd 85 k. Poucos dados (suspeitos de casamento incompleto, nomes com parênteses/ideogramas ou grafias): Ryuichi Sakamoto (1), Shirley Manson (2), Dado Villa-Lobos (2), Arashi (3), Chiquinha Gonzaga (4), Clube da Esquina (4), Eddie Van Halen (6).
- **Atenção:** igualdade exata ignora variações com featuring ("X feat. Y", "X & Y") e grafias; o recorte final precisa dessas variações (A2) e de dedup de versões, senão 5 M linhas inflam o catálogo (hoje "faixa" = muitas gravações/álbuns repetidos).
- **Próximos passos:** (1) dedup por (artista, título normalizado) para contar faixas distintas por artista; (2) incluir variantes com featuring/`&`/`,`; (3) tratar os nomes com parênteses; (4) escolher K faixas por artista e gerar `artist-shortlist.md` + CSV.

### Etapas de ingestão (CONGELADAS até aprovação da Fase A)

Cada etapa tem **saída verificável**; não avançar sem validar a anterior. Seguir SKILL.md §15 (plano curto → implementar → testar → reportar).

### Etapa 0 — Preparação e segurança
- [ ] `.gitignore` (`.env`, `dump/`, `work/`), preencher `server/.env.example` (só nomes), adicionar `MONGODB_URI`, `MONGODB_DB`, `INGEST_PREFIX=notara`, `INGEST_CONCURRENCY=32`.
- [ ] Decidir opção de disco (§4) e confirmar D2 (Mongo vs Postgres) com o usuário.
- [ ] Obter `MONGODB_URI` (não está no `.env`).
- [ ] `server/package.json` + tsconfig strict + vitest.
- **Saída:** projeto `server/` compila; nenhum segredo versionado.

### Etapa 1 — Descompactar e inspecionar
- [ ] `gzip -dc dump/*.gz > work/lrclib.sqlite3` (em background; checar `gzip -t` antes, ~1 h).
- [ ] Abrir **somente leitura** (`PRAGMA query_only=1`): listar `sqlite_master`, contagem de `tracks`/`lyrics`, tamanho por tabela (`dbstat`), amostra de 20 linhas, % instrumental, % com synced, tamanho médio/máx de letra, duplicatas por (artist,name,album,duration).
- [ ] Gravar o relatório em `docs/data-model/lrclib-dump-report.md` e **corrigir §2 deste arquivo** com o schema real.
- [ ] Revisar D6 com a contagem real.
- **Saída:** schema real documentado e números que dimensionam tempo/custo do upload (objetos × ~100/s).

### Etapa 2 — Staging enxuto
- [ ] Exportar só as colunas necessárias, em lotes por `id`, para `work/staging.sqlite3` (ou NDJSON particionado): `track_id, name, artist_name, album_name, duration, lyrics_id, plain, synced, instrumental, timestamps`.
- [ ] Normalização (função única e testada, reaproveitada pela API): minúsculas, NFKD sem acento, trim/espaços, `slug`. Gerar `*_norm`.
- [ ] Apagar `work/lrclib.sqlite3` (340 GB) ao validar contagens.
- **Saída:** staging pequeno e consultável; contagens batendo com a Etapa 1.

### Etapa 3 — Camada Spaces (adapter + testes)
- [ ] `spaces.ts`: cliente S3 (endpoint/região do `.env`, `forcePathStyle` false), `putObject`, `headObject`, retry com backoff exponencial + jitter, tratamento de `SlowDown/503`.
- [ ] Objeto: JSON → gzip → `ContentType: application/json`, `ContentEncoding: gzip`, `ACL: private`, `Metadata`: `schema=1`, `sha256`. Checar `ETag/Content-Length` após PUT.
- [ ] Testes unitários (mock) + **teste real** com 1 objeto em `notara/_test/` (put → head → get → delete).
- **Saída:** round-trip real validado sem expor credenciais.

### Etapa 4 — Pipeline de upload retomável
- [ ] Lê staging em lotes (ex. 5.000 faixas), calcula sha256, pula objetos já `done` no checkpoint (e `HEAD` opcional), envia com `p-limit(INGEST_CONCURRENCY)` e limitador de taxa (~100 req/s configurável).
- [ ] Checkpoint `work/ingest-state.sqlite` (`track_id, lyrics_id, object_key, sha256, size, status[pending|done|failed], attempts, error`). Falhas não derrubam o lote; relatório final com contagem de `failed`.
- [ ] Emite **manifest NDJSON** (uma linha por faixa) em `work/manifests/` e envia ao Spaces (`notara/manifests/{runId}/`). Linha: `{source:"lrclib", sourceTrackId, sourceLyricsId, name, nameNorm, artist, artistNorm, album, albumNorm, durationSec, instrumental, hasPlain, hasSynced, assets:{lyrics:{bucket,key,sha256,size,mime,encoding}}, createdAt, updatedAt}`.
- [ ] Flags: `--limit N`, `--prefix notara/_test`, `--dry-run`, `--resume`, `--run-id`.
- **Saída:** execução piloto com **1.000 faixas** em `notara/_test/`, depois **100 mil**, medindo vazão e custo; só então a carga completa.

### Etapa 5 — Modelo MongoDB e índices (API)
Coleções (todas com `createdAt/updatedAt`, `_id` ObjectId + `uuid` público quando exposto):
- `artists`: `name, nameNorm, slug(unique), aliases[], status`.
- `albums`: `title, titleNorm, slug(unique), artistIds[], status`.
- `songs`: `title, titleNorm, slug(unique), artistIds[], primaryArtistId, albumId, durationSec, isInstrumental, status, source:{name:"lrclib", trackId(unique), lyricsId}`.
- `lyrics`: `songId, languageCode(null=desconhecido), versionNumber, assetId, hasPlain, hasSynced, sourceName, sourceId, rightsStatus:"unknown", editorialStatus:"draft"` (**sem** texto).
- `assets`: `provider:"digitalocean_spaces", bucket, objectKey(unique), mimeType, sizeBytes, checksumSha256, visibility:"private", status:"ready"`.
- `ingest_runs`: `runId, manifestKey, counts, startedAt, finishedAt, status`.

Índices: únicos (`slug`, `source.trackId`, `assets.objectKey`, `assets.checksumSha256` não-único), `songs(titleNorm)`, `songs(artistIds)`, `songs(albumId)`, `artists(nameNorm)`, `artists(aliases)`, `lyrics(songId)`, `songs(status, createdAt)`, **text index** em `titleNorm`+`artistNames` (ou Atlas Search com analyzer pt-BR, se o cluster for Atlas). Slugs com sufixo de desambiguação determinístico em colisão.
- [ ] Schemas Zod + criação idempotente de índices (script de migração versionado, equivalente às "migrations" do SKILL.md).
- **Saída:** `ensureIndexes()` roda em banco limpo; testes com MongoDB em memória/container.

### Etapa 6 — Registro no MongoDB (API lê o manifest)
- [ ] Comando/serviço `registerManifest(runId)` no módulo de domínio (reutilizável por REST/MCP/CLI, SKILL.md regra 11).
- [ ] Ordem: artistas (dedup por `artistNorm`) → álbuns (`albumNorm`+artista) → assets → songs → lyrics, via `bulkWrite` `ordered:false`, lotes de 1.000, **upsert** por chave natural (`source.trackId`, `objectKey`) ⇒ idempotente.
- [ ] Artistas com featuring (`"A, B"`, `"A feat. B"`): **não presumir**; guardar `artist_name` original e só separar com regra conservadora testada; senão marcar como desconhecido.
- [ ] Registrar `ingest_runs`; relatório de inseridos/atualizados/ignorados/erros.
- **Saída:** reexecutar o mesmo manifest não altera contagens.

### Etapa 7 — Validação e auditoria
- [ ] Reconciliação: `tracks` do dump = linhas do manifest = `songs` no Mongo (± instrumentais/sem letra, explicados).
- [ ] Amostragem aleatória (ex. 1.000): `HEAD` no Spaces + `sha256` recalculado = `assets.checksumSha256`.
- [ ] Verificar que **nenhum** objeto é público e que nenhum texto de letra está no Mongo.
- [ ] Consultas de busca de aceitação (“voce”/“você”) com `explain()` usando índice.
- **Saída:** relatório `docs/operations/ingestion-report.md`.

### Etapa 8 — Operação e limpeza
- [ ] Runbook: como reexecutar/retomar, rollback (apagar prefixo `notara/lyrics/v1` só com confirmação), custo estimado de Spaces.
- [ ] Lifecycle para `notara/_test/` (expirar em 7 dias).
- [ ] Remover `work/` e o `.sqlite3` descompactado.
- [ ] Só então iniciar a Fase 0/1 do SKILL.md sobre esses dados (API, editorial, direitos).

## 6. Riscos e pontos em aberto

1. **Disco** (§4) — bloqueia a Etapa 1.
2. **Mongo vs Postgres** (D2) — confirmar.
3. **Direitos autorais** das letras do LRCLIB — manter `unknown/draft/private`; pedir assessoria jurídica antes de qualquer exibição pública.
4. **Volume de objetos** — pode ser dezenas de milhões; custo/tempo a confirmar na Etapa 1 (D6).
5. **Bucket compartilhado** — prefixo `notara/` obrigatório; verificar ACL/CORS atuais antes de escrever.
6. `MONGODB_URI` ainda não fornecida.

## 7. Convenções

- TypeScript strict, ESLint, testes proporcionais ao risco; nunca declarar etapa concluída sem rodar testes/comandos correspondentes.
- Scripts de ingestão idempotentes, com `--dry-run` e logs JSON sem segredos nem letras.
- Não alterar o `.env` real; novas variáveis entram primeiro no `.env.example` (sem valores).

## 8. UI ("Selo de disco", redesenho de 2026-12-23)

- Regras visuais em [DESIGN.md](DESIGN.md); público e propósito em [PRODUCT.md](PRODUCT.md). Fonte Archivo servida de `server/public/fonts` (a CSP não aceita fonte externa).
- Artista sem foto é um selo de disco: `selo()` / `seloMini()` em `server/src/views/selo.ts`. A cor sai do slug; não escolher à mão.
- A letra abre direto na página da música (não há mais carregamento sob demanda na lista). Tamanho da letra fica no navegador (`data-letra`).
- Busca do site: `searchCatalog` em `services/search.ts`; aceita artista e título juntos, com sugestões quando não acha. `?tudo=1` mostra mais. A busca da API paga (`/api/v1`) continua a antiga.
- CSS único em `server/public/style.css` (tokens em `:root`, claro/escuro). Zero `style=""` inline. O `?v=` do CSS e do JS sai do conteúdo do arquivo, sem ajuste manual.
- Celular (`max-width: 767.98px`): barra inferior fixa (Início, Artistas, Buscar, Conta/Entrar) com `aria-current`; o topo esconde a navegação e os botões `.hide-mobile`. Alvos ≥ 44px, inputs 16px, `min-width: 0` em itens de flex/grid, títulos longos com reticências.
- Marcadores do layout preenchidos por sessão em `fillNav` (`<!--NAV:chave-->`, `<!--ACCT:x-->`, `<!--ADMINONLY-->…<!--/ADMINONLY-->`). HTML com sessão sai com `Cache-Control: private, no-store`.
- Contas: `/cadastrar` cria usuário com papel `user` (nunca admin); `/conta`; usuário logado sem admin em `/admin` recebe 403 (sem loop de login).
- Admin edita artista em `/admin/artistas/:slug/editar` (nome, país, bio, trocar/remover foto). **O slug não muda ao renomear.** A URL da foto leva `?v=<sha>` para não servir cache antigo.
- Verificação visual: scripts da skill `ui-mobile-otunac` (Playwright num venv no scratchpad), 1366px e 390px. No Git Bash, rodar com `MSYS_NO_PATHCONV=1`; testar envio de texto acentuado pelo navegador, não pelo curl do Windows (manda ANSI).
- **Decisão (2026-12-02): `SHOW_DRAFT=true` é permitido em produção** por escolha do responsável pelo produto. Letras `rights=unknown/draft` ficam visíveis ao público; o `deploy.sh` só avisa no log, e o rodapé informa a origem (LRCLIB) e o pedido de remoção. Risco de direitos autorais (SKILL.md regras 7–8) aceito conscientemente; reavaliar com assessoria jurídica.

## 9. Internacionalização (2026-12-02)

- Idiomas: `pt` (padrão), `en`, `es`, `tl` (Tagalog), `ceb` (Bisaya/Cebuano). Dicionários em `server/src/i18n/locales/*.ts`; **`pt.ts` é a fonte** e os demais são `Record<Key, string>` (não compila se faltar chave). O teste `i18n: todo idioma…` confere variáveis `{x}` e plural `singular|plural`.
- Escolha: `?lang=xx` (grava cookie) > cookie `notara_lang` > `Accept-Language` (`fil` → `tl`) > `pt`. Troca pelo seletor do topo (`/idioma?l=xx&volta=/caminho`, só caminhos internos) ou na página `/conta`.
- Uso: `t('chave', { var })` e `tn('count.songs', n)` (ou `count()` nas views). O idioma da requisição vem de `AsyncLocalStorage` (middleware em `server.ts`). Textos do JS do navegador vão em `<body data-i18n>` (`jsMessages()`).
- Erros de serviço (`ValidationError`, `SignupError`, `ConflictError`) usam **chaves** (`err.*`); a UI traduz. A API de ingestão responde em português (`tIn('pt', …)`). Mensagens de erro vindas da query string só aparecem se forem chaves conhecidas (`isKey`).
- Conteúdo do catálogo (nomes, títulos, letras, biografias) **não** é traduzido. Tagalog e Bisaya precisam de revisão por falante nativo.

## 10. Discografia paginada e capa do álbum (2026-12-02)

- Página do artista: **10 álbuns por página** (`?pagina=N`, além da última redireciona), ordenados por nº de faixas (maiores primeiro) e título. Só o primeiro álbum vem aberto. Cada álbum mostra só as **10 primeiras faixas** + link "Ver as N músicas do álbum"; a lista completa fica em `/album/:artista/:album`. Serviço: `getAlbumsPage` / `getAlbum` em `services/artists.ts` (constantes `ALBUMS_PER_PAGE`, `TRACKS_PREVIEW`).
- Capa: migration `005_capa_album.sql` (`albums.cover_key/url/sha256/mime`). Objeto em `notara/albums/v1/{sha256}.{ext}` (mesma validação da foto do artista: JPEG/PNG/WebP por magic bytes, até 5 MB), servido por proxy em `/media/albuns/:id/capa?v=<sha>`. Sem capa, mostra um selo na cor do artista.
- Admin edita álbum em `/admin/album/:artista/:album/editar` (título, tipo, enviar/trocar/remover capa). **O slug não muda.** Link "Editar álbum" aparece (só para admin) na página do artista e na do álbum.

## 11. Importação completa — todas as músicas dos 500 artistas (plano em etapas)

**Fonte:** `work/full_catalog.py --all` (57 min, já rodado) gerou `work/full/<slug>.csv`: **159.748 músicas, 45.922 álbuns** (mediana 245 músicas/artista; 13 artistas com mais de 1.000). Regras de dedup/título/álbum no docstring do script. Músicas que já estavam no recorte de 20 mantêm `lrclib_track_id`, título e álbum, então o reenvio **atualiza** em vez de duplicar.

**Envio:** sempre pela API REST (`import-artist.ts --full`), nunca direto no banco. Sem `trackNumber`: o servidor põe música nova no fim do álbum e mantém a posição das existentes; lock por artista (`SELECT … FOR UPDATE`) permite `--concurrency 4`. Retry com backoff cobre reinício do servidor no deploy. Reexecutar é idempotente.

**Piloto em produção (2026-12-02, aprovado para avaliação):** Legião Urbana 131 músicas/30 álbuns em 12 s; Engenheiros do Hawaii 174/39 em 15 s; 0 erros. Ritmo medido **~11 músicas/s** ⇒ ~160 mil músicas ≈ **4 h** de envio no total.

**Lotes** (`work/planejar_lotes_full.py` → `work/full-lotes/lote-NN.txt`, ~8.000 músicas ≈ 12–15 min cada; brasileiros primeiro, depois internacionais do menor para o maior, gigantes > 1.000 músicas por último, 3 por lote):

| Etapa | Lotes | Conteúdo | Validação antes de seguir |
|---|---|---|---|
| E0 | piloto | Legião Urbana, Engenheiros do Hawaii | Usuário avalia o site (feito o envio; aguardando avaliação) |
| E1 | 01–02 | 97 brasileiros (~16 mil músicas) — **feito em 2026-12-02**: 16.111 músicas, 3.945 álbuns, 0 erros (lote 01 11 min; lote 02 38 min por 2 travadas longas, Beth Carvalho 23 min e Gilberto Gil 5 min, recuperadas pelo retry) | Conferir `lote-NN.log` (erros = 0), `reimportar.txt` vazio, 3 artistas por amostragem no site |
| E2 | 03–08 | internacionais pequenos/médios (~47 mil) | Idem, 1 lote por vez |
| E3 | 09–18 | internacionais médios/grandes (~78 mil) | Idem; observar memória/CPU do VPS e tempo de resposta do site |
| E4 | 19–23 | 13 gigantes (Beatles, Elvis, Sinatra, Lata Mangeshkar…) | Conferir paginação da discografia desses artistas |

Comando por lote (dentro de `work/`): `bash importar-full-lote.sh full-lotes/lote-01.txt` → log em `full-lotes/lote-01.log`; artista que falhar vai para `reimportar.txt` como `FULL: <nome>` (reimportar com o mesmo comando para um arquivo com só esses nomes). **Não avançar de etapa sem o OK do usuário.**

**Casos conhecidos:**
- Sem dados no dump: `Parliament-Funkadelic`, `Tony Bellotto` (ficam de fora).
- Duplicatas da lista-semente com mesmo slug: `宇多田ヒカル (Hikaru Utada)` ≡ `Hikaru Utada` e `坂本龍一 (Ryuichi Sakamoto)` ≡ `Ryuichi Sakamoto`; o CSV fica com um só nome (o último gravado) e os lotes usam esse nome. Ver `work/reimportar-notas.md`.
- Caetano Veloso está na seção **internacional** da lista-semente (entra num lote internacional, sem `countryCode=BR`). Corrigir o país no admin se desejado.
- Ordem das faixas é por popularidade no LRCLIB (o dump não tem número de faixa); alguns títulos-lixo de versão única e créditos errados do LRCLIB permanecem — corrigir no admin conforme aparecerem.
