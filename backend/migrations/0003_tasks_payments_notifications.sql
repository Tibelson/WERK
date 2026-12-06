-- 0003 — tables owned by the TASKS, PAYMENTS and NOTIFICATIONS modules,
-- plus the cross-cutting sync_ops idempotency table.

-- ───────────────────────── tasks module ─────────────────────────
-- Two-sided completion. One row per agreement; each side fills its own column,
-- and the work is done only when both are present (architecture.md §5).
CREATE TABLE completions (
  agreement_id             uuid PRIMARY KEY REFERENCES agreements (id) ON DELETE CASCADE,
  worker_confirmed_at      timestamptz,
  poster_confirmed_at      timestamptz,
  poster_marked_paid_at    timestamptz,
  worker_confirmed_paid_at timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX completions_updated_idx ON completions (updated_at, agreement_id);

CREATE TABLE reports (
  id           uuid PRIMARY KEY,  -- client UUID, so an offline report keeps its id
  agreement_id uuid NOT NULL REFERENCES agreements (id) ON DELETE CASCADE,
  reporter_id  uuid NOT NULL REFERENCES users (id),
  type         text NOT NULL CHECK (type IN ('no_show', 'not_paid', 'unsafe', 'other')),
  details      text,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution   text,
  resolved_by  uuid REFERENCES users (id),
  resolved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- The admin queue reads this constantly; partial index keeps it cheap.
CREATE INDEX reports_open_idx ON reports (status, created_at)
  WHERE status = 'open';
CREATE INDEX reports_agreement_idx ON reports (agreement_id);

-- ──────────────────────── payments module ────────────────────────
-- WERK records payment claims; it never moves money (research.md §8).
-- Append-only: each declaration is an event, so a dispute can be reconstructed.
CREATE TABLE payment_events (
  id           bigserial PRIMARY KEY,
  agreement_id uuid NOT NULL REFERENCES agreements (id) ON DELETE CASCADE,
  actor_id     uuid NOT NULL REFERENCES users (id),
  declaration  text NOT NULL CHECK (declaration IN ('marked_paid', 'confirmed_received', 'not_received')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payment_events_agreement_idx ON payment_events (agreement_id, created_at);

-- ────────────────────── notifications module ──────────────────────
CREATE TABLE ratings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_id uuid NOT NULL REFERENCES agreements (id) ON DELETE CASCADE,
  rater_id     uuid NOT NULL REFERENCES users (id),
  ratee_id     uuid NOT NULL REFERENCES users (id),
  stars        integer NOT NULL,
  comment      text,
  created_at   timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ratings_stars_range CHECK (stars BETWEEN 1 AND 5),
  -- One rating per person per agreement.
  CONSTRAINT ratings_once_per_rater UNIQUE (agreement_id, rater_id)
);

CREATE INDEX ratings_ratee_idx ON ratings (ratee_id);

-- What we tried to send, and what happened. This is what you read when a user
-- says "I never got the message" (notification-event skill).
CREATE TABLE notification_log (
  id           bigserial PRIMARY KEY,
  recipient_id uuid REFERENCES users (id),
  channel      text NOT NULL CHECK (channel IN ('sms', 'push')),
  template     text NOT NULL,
  event_key    text NOT NULL,
  status       text NOT NULL CHECK (status IN ('queued', 'sent', 'failed')),
  failure_reason text,
  attempts     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),

  -- A retried background job must not send twice: keyed on
  -- (event, recipient, template).
  CONSTRAINT notification_log_once UNIQUE (event_key, recipient_id, template)
);

-- ───────────────────── cross-cutting: idempotency ─────────────────────
-- Every write reachable from offline sync or a retry is recorded here. A key
-- already present returns its stored result unchanged, never a second row
-- (AGENTS.md rule 4, rules/sync-offline.md).
CREATE TABLE sync_ops (
  idempotency_key uuid PRIMARY KEY,
  user_id         uuid NOT NULL REFERENCES users (id),
  op_type         text NOT NULL,
  status          text NOT NULL CHECK (status IN ('ok', 'rejected')),
  reason          text,
  result          jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sync_ops_user_idx ON sync_ops (user_id, created_at DESC);
