-- 005: créditos, pagamentos Pix, chaves de API e consumo.
-- Regra de negócio: 1 crédito = 1 requisição à API. R$ 50,00 = 50.000 créditos; R$ 100,00 = 100.000 créditos.
-- O saldo fica em users.credits (nunca negativo). Movimentos de compra/ajuste vão para credit_entries (extrato);
-- o consumo de cada requisição vai para api_requests (dashboard). Todo crédito concedido por Pix tem ref_key único.

ALTER TABLE users
  ADD COLUMN credits bigint NOT NULL DEFAULT 0 CHECK (credits >= 0),
  ADD COLUMN terms_version text,
  ADD COLUMN terms_accepted_at timestamptz;

-- Extrato: só acréscimo/ajuste. kind: pix (compra), admin (ajuste manual com motivo).
CREATE TABLE credit_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta bigint NOT NULL CHECK (delta <> 0),
  kind text NOT NULL CHECK (kind IN ('pix','admin')),
  ref_key text UNIQUE,
  note text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX credit_entries_user_idx ON credit_entries(user_id, created_at DESC);

-- Cobranças Pix (AbacatePay). O valor e os créditos são definidos no servidor a partir do pacote.
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pack_id text NOT NULL,
  pix_id text NOT NULL UNIQUE,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  credits bigint NOT NULL CHECK (credits > 0),
  status text NOT NULL DEFAULT 'PENDING',
  br_code text NOT NULL DEFAULT '',
  br_code_base64 text NOT NULL DEFAULT '',
  expires_at timestamptz,
  dev_mode boolean NOT NULL DEFAULT false,
  credited boolean NOT NULL DEFAULT false,
  credited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_user_idx ON payments(user_id, created_at DESC);
CREATE INDEX payments_open_idx ON payments(created_at) WHERE credited = false;

-- Eventos de webhook já processados (idempotência). event_id é o id do evento ou o sha256 do corpo.
CREATE TABLE webhook_events (
  event_id text PRIMARY KEY,
  event text,
  pix_id text,
  received_at timestamptz NOT NULL DEFAULT now()
);

-- Chaves de API. O banco guarda só o SHA-256; o texto da chave é mostrado uma única vez.
CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX api_keys_user_idx ON api_keys(user_id);

-- Uma linha por requisição à API paga (dashboard de consumo). charged = créditos debitados (0 se a resposta foi erro).
CREATE TABLE api_requests (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  api_key_id uuid REFERENCES api_keys(id) ON DELETE SET NULL,
  method text NOT NULL,
  endpoint text NOT NULL,
  status smallint NOT NULL,
  charged smallint NOT NULL DEFAULT 0,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_requests_user_time_idx ON api_requests(user_id, created_at DESC);
CREATE INDEX api_requests_key_idx ON api_requests(api_key_id, created_at DESC);
