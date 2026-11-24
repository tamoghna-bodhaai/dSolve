-- Accounts, credits, server-side history and monitoring.
-- Plain SQL; applied in filename order by scripts/migrate.ts.

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL UNIQUE CHECK (email = lower(email)),
  code_hash      text NOT NULL,
  credits        integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  try_first      boolean NOT NULL DEFAULT false,
  failed_logins  integer NOT NULL DEFAULT 0,
  locked_until   timestamptz,
  note           text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz
);

-- The admin is not a row in users (its credentials live in env), so its
-- sessions carry user_id NULL and role 'admin'.
CREATE TABLE sessions (
  id          text PRIMARY KEY,               -- sha256 of the cookie token
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('student', 'admin')),
  expires_at  timestamptz NOT NULL,
  ip          text NOT NULL DEFAULT '',
  user_agent  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'admin') = (user_id IS NULL))
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Failed sign-ins, for the per-IP throttle. Rows older than the window are
-- pruned opportunistically on insert.
CREATE TABLE login_failures (
  id     bigserial PRIMARY KEY,
  ip     text NOT NULL,
  email  text NOT NULL,
  at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_failures_ip_at ON login_failures (ip, at);

CREATE TABLE solves (
  id              text PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  source          text NOT NULL DEFAULT 'photo' CHECK (source IN ('photo', 'text', 'edit', 'import')),
  instruction     text NOT NULL DEFAULT '',
  try_first       boolean NOT NULL DEFAULT false,
  locked          boolean NOT NULL DEFAULT false,
  status          text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'failed', 'no-question')),
  classification  jsonb,
  solution        jsonb,
  tier            text,
  meta            jsonb,
  thumb           text,
  thread          jsonb NOT NULL DEFAULT '[]',
  explanations    jsonb NOT NULL DEFAULT '{}',
  practice        jsonb NOT NULL DEFAULT '[]',
  hint_used       boolean NOT NULL DEFAULT false,
  gave_up         boolean NOT NULL DEFAULT false,
  cost_usd        double precision NOT NULL DEFAULT 0,
  credits         integer NOT NULL DEFAULT 0
);
CREATE INDEX solves_user_created ON solves (user_id, created_at DESC);
CREATE INDEX solves_created ON solves (created_at DESC);

CREATE TABLE attempts (
  id          bigserial PRIMARY KEY,
  solve_id    text NOT NULL REFERENCES solves(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo       text,
  review      jsonb,
  verdict     text,
  credits     integer NOT NULL DEFAULT 0,
  cost_usd    double precision NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempts_solve ON attempts (solve_id);

CREATE TABLE usage_events (
  id          bigserial PRIMARY KEY,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  kind        text NOT NULL CHECK (kind IN ('solve', 'tutor', 'practice', 'attempt')),
  solve_id    text,
  credits     integer NOT NULL DEFAULT 0,
  cost_usd    double precision NOT NULL DEFAULT 0,
  calls       jsonb NOT NULL DEFAULT '[]',
  ms          integer NOT NULL DEFAULT 0,
  status      text NOT NULL CHECK (status IN ('ok', 'failed', 'refused')),
  error       text NOT NULL DEFAULT '',
  ip          text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_created ON usage_events (created_at DESC);
CREATE INDEX usage_user_created ON usage_events (user_id, created_at DESC);

CREATE TABLE credit_ledger (
  id             bigserial PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta          integer NOT NULL,
  balance_after  integer NOT NULL,
  reason         text NOT NULL,
  ref            text NOT NULL DEFAULT '',
  actor          text NOT NULL DEFAULT 'system',
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_user_created ON credit_ledger (user_id, created_at DESC);

CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text NOT NULL DEFAULT ''
);

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor       text NOT NULL,
  action      text NOT NULL,
  target      text NOT NULL DEFAULT '',
  detail      jsonb NOT NULL DEFAULT '{}',
  ip          text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created ON audit_log (created_at DESC);
