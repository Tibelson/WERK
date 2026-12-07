-- 0004_agents_devices.sql — assisted registration and push tokens.
-- Append-only: never edit an applied migration (rules/database.md).

-- ───────────────────────── identity: agent registration ─────────────────────────
-- An agent-registered worker exists before they have proved the phone is theirs
-- (architecture.md §8.2). `confirmed_at` is NULL until they sign in with an OTP
-- or confirm over USSD; a NULL here blocks applying. Every other way in proves
-- the phone at creation, so existing rows are backfilled as confirmed.
ALTER TABLE users
  ADD COLUMN agent_id     uuid REFERENCES users (id),
  ADD COLUMN confirmed_at timestamptz;

UPDATE users SET confirmed_at = created_at WHERE confirmed_at IS NULL;

-- Any insert that does not say otherwise is confirmed now; only the agent
-- registration use case inserts an explicit NULL.
ALTER TABLE users ALTER COLUMN confirmed_at SET DEFAULT now();

ALTER TABLE users
  ADD CONSTRAINT users_agent_pending_only
    CHECK (confirmed_at IS NOT NULL OR created_via = 'agent');

CREATE INDEX users_agent_idx ON users (agent_id, created_at DESC) WHERE agent_id IS NOT NULL;

-- ─────────────────────────── notifications: push tokens ───────────────────────────
-- Owned by the NOTIFICATIONS module. One row per device token; registering a
-- token again moves it to the caller (a shared phone changes hands).
CREATE TABLE device_tokens (
  token      text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform   text NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX device_tokens_user_idx ON device_tokens (user_id);
