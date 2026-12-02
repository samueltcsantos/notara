-- 003: usuários e papéis (SKILL.md §4.1). Senha sempre como hash (scrypt), nunca em texto puro.

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','pending')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CONSTRAINT users_email_normalizado CHECK (email = lower(btrim(email))),
  CONSTRAINT users_email_unico UNIQUE (email)
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','editor','reviewer','admin','api_developer')),
  PRIMARY KEY (user_id, role)
);
