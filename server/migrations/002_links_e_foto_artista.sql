-- 002: letras saem do Postgres (ficam no DigitalOcean Spaces); o banco guarda só o link/chave.
-- Foto e bibliografia do artista. Ver SKILL.md regra 5 e CLAUDE.md D3.

-- Artista: foto (objeto no Spaces) e bibliografia (coluna bio já existe em 001).
ALTER TABLE artists
  ADD COLUMN image_key text,
  ADD COLUMN image_url text,
  ADD COLUMN image_sha256 text,
  ADD COLUMN image_mime text;

-- Letras: referência ao objeto JSON.gz no Spaces (content-addressed).
ALTER TABLE lyrics DROP CONSTRAINT IF EXISTS lyrics_check;
ALTER TABLE lyrics
  DROP COLUMN plain_text,
  DROP COLUMN synced_text,
  ADD COLUMN has_plain boolean NOT NULL DEFAULT false,
  ADD COLUMN has_synced boolean NOT NULL DEFAULT false,
  ADD COLUMN content_key text,
  ADD COLUMN content_url text,
  ADD COLUMN content_sha256 text,
  ADD COLUMN content_size integer,
  ADD CONSTRAINT lyrics_content_required CHECK (content_key IS NOT NULL AND content_url IS NOT NULL),
  ADD CONSTRAINT lyrics_has_some_text CHECK (has_plain OR has_synced);

-- Não único: letras idênticas deduplicam pelo hash, então duas músicas podem apontar para o mesmo objeto.
CREATE INDEX lyrics_content_key_idx ON lyrics(content_key);
