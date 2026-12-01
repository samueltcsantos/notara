CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent não é IMMUTABLE; wrapper necessário para índices.
CREATE OR REPLACE FUNCTION immutable_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT public.unaccent('public.unaccent', $1) $$;

CREATE TYPE editorial_status AS ENUM ('draft','review','approved','published','rejected','archived');
CREATE TYPE rights_status AS ENUM ('unknown','pending','licensed','authorized','public_domain','user_submitted','rejected','takedown');

-- Artistas
CREATE TABLE artists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  country_code char(2),
  bio text,
  status editorial_status NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX artists_name_trgm ON artists USING gin (immutable_unaccent(lower(name)) gin_trgm_ops);

-- Álbuns (pertencem a um artista principal)
CREATE TYPE album_type AS ENUM ('album','ep','single','compilation','live','soundtrack','unknown');
CREATE TABLE albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  title text NOT NULL,
  slug text NOT NULL,
  album_type album_type NOT NULL DEFAULT 'unknown',
  release_date date,
  status editorial_status NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (artist_id, slug)
);
CREATE INDEX albums_artist_idx ON albums(artist_id);
CREATE INDEX albums_title_trgm ON albums USING gin (immutable_unaccent(lower(title)) gin_trgm_ops);

-- Músicas
CREATE TABLE songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL,
  primary_artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  duration_seconds integer,
  is_instrumental boolean NOT NULL DEFAULT false,
  status editorial_status NOT NULL DEFAULT 'published',
  source_name text,
  source_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (primary_artist_id, slug),
  UNIQUE (source_name, source_id)
);
CREATE INDEX songs_title_trgm ON songs USING gin (immutable_unaccent(lower(title)) gin_trgm_ops);

-- Faixas do álbum (ordem, como no Spotify)
CREATE TABLE album_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id uuid NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  disc_number smallint NOT NULL DEFAULT 1,
  track_number smallint NOT NULL,
  UNIQUE (album_id, disc_number, track_number),
  UNIQUE (album_id, song_id)
);
CREATE INDEX album_tracks_song_idx ON album_tracks(song_id);

-- Participações (feat. etc.)
CREATE TYPE song_artist_role AS ENUM ('primary','featured','performer','band','remixer');
CREATE TABLE song_artists (
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  artist_id uuid NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  role song_artist_role NOT NULL DEFAULT 'primary',
  billing_order smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (song_id, artist_id, role)
);

-- Letras (versionadas). NOTA: texto no Postgres nesta fase inicial (ver README); migrar p/ Spaces depois.
CREATE TABLE lyrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1,
  version_label text,
  language_code text,
  plain_text text,
  synced_text text,
  source_name text,
  source_id text,
  rights_status rights_status NOT NULL DEFAULT 'unknown',
  rights_holder text,
  editorial_status editorial_status NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (song_id, version_number),
  CHECK (plain_text IS NOT NULL OR synced_text IS NOT NULL)
);
