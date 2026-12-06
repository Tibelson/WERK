-- 0001_identity.sql — tables owned by the IDENTITY module.
-- Append-only: never edit an applied migration (rules/database.md).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('worker', 'poster', 'agent', 'admin');
CREATE TYPE verification_tier AS ENUM ('phone', 'id_submitted', 'id_verified');
CREATE TYPE created_via AS ENUM ('app', 'web', 'ussd', 'agent');

CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone             text NOT NULL UNIQUE,
  name              text,
  role              user_role NOT NULL DEFAULT 'worker',
  verification_tier verification_tier NOT NULL DEFAULT 'phone',
  area              text,
  lang              text NOT NULL DEFAULT 'en',
  created_via       created_via NOT NULL DEFAULT 'app',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- E.164 Ghana. Enforced here as well as in the use case, so a bad number
  -- cannot enter through any channel.
  CONSTRAINT users_phone_e164 CHECK (phone ~ '^\+233[0-9]{9}$')
);

CREATE TABLE worker_profiles (
  user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  categories     text[] NOT NULL DEFAULT '{}',
  bio            text,
  rating_avg     numeric(2, 1),
  jobs_completed integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT worker_rating_range CHECK (rating_avg IS NULL OR (rating_avg >= 1 AND rating_avg <= 5)),
  CONSTRAINT worker_jobs_completed_positive CHECK (jobs_completed >= 0)
);

CREATE TABLE poster_profiles (
  user_id          uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  type             text NOT NULL CHECK (type IN ('business', 'individual')),
  business_name    text,
  verified_business boolean NOT NULL DEFAULT false,
  rating_avg       numeric(2, 1),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE verifications (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id_type        text NOT NULL CHECK (id_type IN ('ghana_card', 'voter', 'passport')),
  -- The raw ID number is NEVER stored, only a hash (rules/database.md,
  -- privacy-review). The image lives in object storage, referenced by key.
  id_number_hash text NOT NULL,
  image_key      text,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason         text,
  consent_at     timestamptz NOT NULL,
  reviewed_by    uuid REFERENCES users (id),
  reviewed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX verifications_pending_idx ON verifications (status, created_at)
  WHERE status = 'pending';
CREATE INDEX verifications_user_idx ON verifications (user_id);

-- OTP codes. Hashed, short-lived, single use (auth-otp skill).
CREATE TABLE otp_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone      text NOT NULL,
  code_hash  text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  attempts   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX otp_codes_phone_idx ON otp_codes (phone, created_at DESC);

-- Append-only record of who did what. Required for every admin and agent
-- action (observability skill).
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  actor_id    uuid REFERENCES users (id),
  actor_role  user_role,
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text NOT NULL,
  reason      text,
  request_id  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_target_idx ON audit_log (target_type, target_id, created_at DESC);
