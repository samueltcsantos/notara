-- 005: capa do álbum (objeto no Spaces, content-addressed, mesmo padrão da foto do artista).
ALTER TABLE albums
  ADD COLUMN IF NOT EXISTS cover_key text,
  ADD COLUMN IF NOT EXISTS cover_url text,
  ADD COLUMN IF NOT EXISTS cover_sha256 text,
  ADD COLUMN IF NOT EXISTS cover_mime text;
