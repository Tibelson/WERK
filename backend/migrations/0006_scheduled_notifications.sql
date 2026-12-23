-- Notifications-owned durable queue. No phone numbers or message bodies stored.
CREATE TABLE scheduled_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_id uuid NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('job_reminder', 'completion_prompt')),
  due_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  next_attempt_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token uuid,
  lease_until timestamptz,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agreement_id, recipient_id, kind),
  CHECK (expires_at > due_at)
);
CREATE INDEX scheduled_notifications_due_idx
  ON scheduled_notifications(next_attempt_at, id)
  WHERE status IN ('pending', 'sending');
CREATE INDEX agreements_reminders_idx ON agreements(starts_at, id);
