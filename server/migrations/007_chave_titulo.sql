-- 007: chave de identidade do título (mesma chave no mesmo artista = mesma música).
-- Calculada em TypeScript (services/titles.ts: songTitleKey) na ingestão e pela limpeza do catálogo
-- (npm run limpar:catalogo). Fica NULL até a limpeza rodar; a ingestão cai na regra antiga por slug.
ALTER TABLE songs ADD COLUMN IF NOT EXISTS title_key text;
CREATE INDEX IF NOT EXISTS songs_artist_title_key_idx ON songs (primary_artist_id, title_key);
