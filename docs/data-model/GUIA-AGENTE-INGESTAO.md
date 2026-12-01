# Guia do agente — recorte NOTARA e ingestão gradual por artista

Leia antes: `CLAUDE.md` (decisões D1–D7, riscos) e `SKILL.md` (spec do produto, regras de direitos). Este guia explica **os dados do recorte** e **como ingerir um artista de cada vez**. Nada aqui foi ingerido ainda.

## 1. O que há no pacote

| Arquivo | Conteúdo |
|---|---|
| `lyrics.ndjson` | 9.803 faixas (≤20 por artista, 500 artistas). **1 linha JSON = 1 faixa**, UTF-8, ordenado por artista e depois `rank` (linhas do mesmo artista são contíguas) |
| `artist-shortlist.csv` | Mesmas faixas, **sem texto** (índice leve para consulta/filtragem) |
| `artist-stats.csv` | 1 linha por artista: `linhas_dump`, `titulos_distintos`, `titulos_com_letra`, `status` |
| `500_cantores_bandas_mundiais_com_brasileiros.md` | Lista-semente (grupo "Artistas internacionais" / "Artistas brasileiros"; numeração ≠ ranking) |
| `match.py`, `shortlist.py` | Como o recorte foi gerado (precisam do dump de 340 GB, que **não** vai no pacote — só para referência) |

O dump original (`lrclib-db-dump-20261119T035719Z.sqlite3`) **não é necessário** para a ingestão: tudo que importa já está em `lyrics.ndjson`.

## 2. Esquema de cada linha de `lyrics.ndjson`

| Campo | Tipo | Significado |
|---|---|---|
| `grupo` | string | `Artistas internacionais` ou `Artistas brasileiros` (da lista-semente) |
| `artista` | string | Nome **da lista-semente** (chave de agrupamento do artista) |
| `rank` | int 1–20 | Posição da faixa dentro do artista (1 = mais relevante) |
| `versoes` | int | Nº de registros duplicados/variantes dessa faixa no dump (proxy de popularidade; **não** é nº de reproduções) |
| `track_id` | int | `tracks.id` no LRCLIB — **chave natural única** da faixa |
| `lyrics_id` | int\|null | `lyrics.id` no LRCLIB (versão de letra usada = `tracks.last_lyrics_id`) |
| `titulo`, `album` | string | Como grafados no dump (podem ter sufixos "Remastered", "Radio Edit"…) |
| `artista_dump` | string | Grafia do artista no dump (pode ter `feat.`/acentos diferentes da lista) |
| `duracao_s` | number | Duração em segundos |
| `plain_lyrics` | string\|null | Letra em texto simples |
| `synced_lyrics` | string\|null | Letra sincronizada formato LRC (`[mm:ss.xx] texto`) |
| `lyricsfile` | string\|null | Formato rico do LRCLIB (sincronia por palavra), texto bruto (YAML/JSON-like; **não parseado**) |
| `instrumental` | bool | `true` = sem letra (o recorte já exclui, mas valide) |
| `source` | string\|null | Origem informada no LRCLIB (contribuição de usuário/ferramenta) |
| `origem` | string | `lrclib-dump-20261119` (rastreabilidade) |

Não existem no dump: gênero, ano, país, compositor, idioma, popularidade real, capa. Não inventar — marcar como `unknown` (SKILL.md regra 9).

## 3. Como localizar informações

Ler em streaming (não carregar tudo; ~120 MB descompactado cabe, mas mantenha o hábito):

```python
import json, itertools
def tracks_of(artist, path='lyrics.ndjson'):
    with open(path, encoding='utf8') as f:
        for line in f:
            o = json.loads(line)
            if o['artista'] == artist: yield o
# Ex.: list(tracks_of('Legião Urbana'))  -> até 20 faixas, já em ordem de rank

def artists(path='artist-shortlist.csv'):      # índice leve, sem ler letras
    import csv; return sorted({r['artista'] for r in csv.DictReader(open(path, encoding='utf-8-sig'))})
```

Para processar 1 artista em O(1) sem varrer o arquivo todo, construa **uma vez** um índice de offsets (`artista -> (byte_inicio, byte_fim)`) em `work/artist-offsets.json`, aproveitando que as linhas são contíguas por artista.

Consultas úteis no CSV: artistas com poucas faixas = `artist-stats.csv` onde `titulos_com_letra < 20` (18 casos, ex.: Chiquinha Gonzaga 1, Eddie Van Halen 2, Kiko Loureiro 2, Dado Villa-Lobos 2, Clube da Esquina 4, Ary Barroso 5). Alguns são instrumentistas/compositores — **revisar antes de ingerir** se fazem sentido no catálogo.

## 4. Ingestão gradual: 1 artista por vez

Princípio: unidade de trabalho = **um artista** (≤20 faixas). Cada execução é idempotente, retomável e termina com um relatório que o usuário aprova antes do próximo. Seguir CLAUDE.md D1 (Spaces primeiro → manifest → API registra no MongoDB), D3 (letra nunca no banco), D4 (`rights_status: unknown`, `editorial_status: draft`, objetos privados).

CLI sugerida (`server/scripts/ingest/`):
```
ingest-artist --artist "Legião Urbana" [--dry-run] [--prefix notara/_test] [--stage spaces|register|all]
ingest-status                    # tabela artista -> {pendente|spaces_ok|registrado|erro}
```

Fluxo por artista:
1. **Selecionar** as linhas do artista (§3). Validar: ≤20, `track_id` únicos, nenhuma `instrumental=true`, pelo menos `plain_lyrics` ou `synced_lyrics`.
2. **Normalizar** (função única, reutilizada pela API): `nameNorm` = minúsculas, sem acento, sem pontuação, espaços colapsados; `slug` a partir de `nameNorm`; `titleNorm` idem. Colisão de slug → sufixo determinístico.
3. **Spaces** (`--stage spaces`): para cada faixa montar o objeto `{schemaVersion:1, plain, synced, lyricsfile?}` → JSON → gzip; `sha256` do conteúdo; chave **content-addressed**
   `notara/lyrics/v1/{sha[0:2]}/{sha[2:4]}/{sha}.json.gz`, `ACL private`, `ContentEncoding: gzip`, metadata `sha256`/`schema`. Pular se `HEAD` já existe com mesmo sha. Credenciais **só** de `server/.env` (`DO_SPACES_KEY/SECRET/NAME/REGION/ENDPOINT/URL`); nunca logar. Prefixo `notara/` obrigatório (bucket compartilhado). Testar primeiro com `--prefix notara/_test`.
4. **Manifest**: gravar `work/manifests/{artist-slug}.ndjson` (uma linha por faixa: ids de origem, nomes e `*Norm`, duração, `assets.lyrics{bucket,key,sha256,size,mime,encoding}`, flags hasPlain/hasSynced) e enviar a cópia para `notara/manifests/{runId}/`.
5. **Registro** (`--stage register`, API/serviço de domínio): upsert idempotente no MongoDB lendo **somente o manifest** — `artists` (por `nameNorm`), `albums`, `assets` (por `objectKey`), `songs` (por `source.trackId`), `lyrics` (sem texto; `rightsStatus: unknown`, `editorialStatus: draft`). Índices em CLAUDE.md §5 Etapa 5.
6. **Relatório** por artista: nº de faixas lidas/enviadas/puladas/erros, bytes enviados, IDs criados. Reexecutar o mesmo artista **não** pode alterar contagens.
7. **Parar e pedir aprovação** antes do próximo artista (ou do próximo lote definido pelo usuário). Sugestão de ordem: 1 artista piloto → 5 → 25 → restante, por `grupo`.

Pontos a decidir/confirmar com o usuário antes de começar:
- MongoDB substitui PostgreSQL no projeto todo? (CLAUDE.md D2) e `MONGODB_URI` (não está no `.env`).
- Guardar `lyricsfile` (~75% do volume) ou só plain+synced? (≈31 MB vs ≈121 MB no total; ambos pequenos).
- Bucket público ou privado hoje; CORS/ACL atuais.

## 5. Direitos e cuidados (resumo)

- Letras do LRCLIB são contribuições de terceiros; **direitos desconhecidos**. Uso interno; **não publicar**, não indexar para busca pública, não expor via API/MCP sem licença (SKILL.md regras 7–8, §4.6).
- Manter `origem`/`source` e `track_id` para permitir remoção sob solicitação.
- Não criar `plain_text_search` no banco sem licença.
- Nunca commitar `.env`, `lyrics.ndjson` nem os zips (use `.gitignore`).

## 6. Estado atual (2026-11-30)

Fase A concluída: 498/500 artistas casados exatamente + 2 por variações (todos os 500 no recorte), 9.803 faixas, ≈121 MB de texto (≈22 MB zip). Ingestão **não iniciada**; Etapas 2–8 do CLAUDE.md estão congeladas até o usuário aprovar o recorte e responder às decisões acima.
