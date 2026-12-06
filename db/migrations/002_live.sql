-- dSolve Live: one row per question worked on live. Camera frames are never
-- stored; `state` holds the transcribed lines and which one is wrong.

CREATE TABLE live_sessions (
  solve_id    text PRIMARY KEY REFERENCES solves(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state       jsonb NOT NULL,
  thread      jsonb NOT NULL DEFAULT '[]',
  budget_usd  double precision NOT NULL,
  spent_usd   double precision NOT NULL DEFAULT 0,
  paid        boolean NOT NULL DEFAULT false,
  credits     integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_sessions_user ON live_sessions (user_id);

ALTER TABLE usage_events DROP CONSTRAINT usage_events_kind_check;
ALTER TABLE usage_events ADD CONSTRAINT usage_events_kind_check
  CHECK (kind IN ('solve', 'tutor', 'practice', 'attempt', 'live'));
