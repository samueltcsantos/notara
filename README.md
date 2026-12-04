# Notara — primeira versão (catálogo + letras)

## Subir
```
docker compose up -d                # Postgres 16 em localhost:5432 (volume notara-pgdata)
cd server && npm install
npm run migrate                     # aplica migrations/*.sql
npm run seed                        # artistas/álbuns/músicas (+ letras, se work/lrclib.sqlite3 existir)
npm run dev                         # http://localhost:3000
```
Config em `server/.env` (`DATABASE_URL`, `PORT`, `SHOW_DRAFT`).

## Modelo (estilo Spotify)
`artists` → `albums` (artist_id) → `album_tracks` (disc/track, ordem) → `songs` → `lyrics` (versionadas).
`song_artists` guarda participações (feat.). Para inserir: artista → álbum → música → faixa do álbum → letra.

## Direitos
Letras do seed entram `rights_status=unknown`, `editorial_status=draft`. O site só exibe letras `published`,
exceto com `SHOW_DRAFT=true` (somente dev). **Desvio consciente do SKILL.md:** nesta fase o texto da letra
fica no Postgres (`lyrics.plain_text/synced_text`); migrar para Spaces quando houver fluxo de licenciamento.

## Importação via API REST (um artista por vez)
O script nunca toca no banco: tudo passa pelo servidor. Defina `INGEST_API_TOKEN` (≥24 chars) no `server/.env` do servidor; sem ele a API de escrita fica desligada (404).

```
cd server && npm run import:artist -- --artist "Legião Urbana" [--api http://localhost:3000] [--limit N] [--dry-run]
```
Endpoints (`Authorization: Bearer <token>`, JSON, idempotentes): `POST /internal/ingest/artists`, `/artists/:artist/albums`,
`/artists/:artist/albums/:album/tracks`, `/songs/:id/lyrics` (grava no Spaces; sempre `rights=unknown`, `draft`).
