-- 0002_jobs.sql — tables owned by the JOBS module.

CREATE TYPE job_status AS ENUM ('open', 'filled', 'in_progress', 'completed', 'cancelled');
CREATE TYPE application_status AS ENUM ('pending', 'accepted', 'rejected', 'withdrawn');
CREATE TYPE pay_unit AS ENUM ('hour', 'shift', 'task');
CREATE TYPE channel AS ENUM ('android', 'ios', 'web', 'ussd', 'agent');

CREATE TABLE jobs (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id                uuid NOT NULL REFERENCES users (id),
  title                    text NOT NULL,
  category                 text NOT NULL,
  description              text,
  -- Money is integer pesewas, bigint, named *_pesewas (AGENTS.md rule 1).
  pay_amount_pesewas       bigint NOT NULL,
  pay_unit                 pay_unit NOT NULL,
  area                     text NOT NULL,
  landmark                 text,
  gps_address              text,
  lat                      double precision,
  lng                      double precision,
  starts_at                timestamptz NOT NULL,
  duration_minutes         integer,
  slots                    integer NOT NULL,
  requirements             text,
  requires_verified_worker boolean NOT NULL DEFAULT false,
  status                   job_status NOT NULL DEFAULT 'open',
  short_code               text NOT NULL UNIQUE,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT jobs_slots_positive CHECK (slots > 0),
  CONSTRAINT jobs_pay_positive CHECK (pay_amount_pesewas > 0),
  -- The code workers dial on USSD, e.g. J4821.
  CONSTRAINT jobs_short_code_format CHECK (short_code ~ '^J[0-9]{4}$')
);

-- Drives the browse query: open jobs, filtered by category/area, soonest first.
CREATE INDEX jobs_browse_idx ON jobs (status, starts_at)
  WHERE status = 'open';
CREATE INDEX jobs_category_area_idx ON jobs (category, area, starts_at);
CREATE INDEX jobs_poster_idx ON jobs (poster_id, created_at DESC);
-- /v1/sync/changes pages by this.
CREATE INDEX jobs_updated_idx ON jobs (updated_at, id);

CREATE TABLE applications (
  id           uuid PRIMARY KEY,  -- client-generated UUID, so offline rows keep their id
  job_id       uuid NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  worker_id    uuid NOT NULL REFERENCES users (id),
  status       application_status NOT NULL DEFAULT 'pending',
  -- Which channel the worker applied through. Recorded for the report and for
  -- debugging sync; defaults to web because that is the only channel that can
  -- omit it today.
  channel      channel NOT NULL DEFAULT 'web',
  message      text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),

  -- One application per worker per job, enforced by the database so a race
  -- between two channels cannot create two (rules/database.md).
  CONSTRAINT applications_unique_worker_job UNIQUE (job_id, worker_id)
);

CREATE INDEX applications_job_idx ON applications (job_id, status);
CREATE INDEX applications_worker_idx ON applications (worker_id, created_at DESC);
CREATE INDEX applications_updated_idx ON applications (updated_at, id);

-- A frozen snapshot of the terms at the moment of acceptance. Editing the job
-- afterwards must never change an agreement — this is the dispute record.
CREATE TABLE agreements (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id             uuid NOT NULL REFERENCES jobs (id),
  application_id     uuid NOT NULL UNIQUE REFERENCES applications (id),
  worker_id          uuid NOT NULL REFERENCES users (id),
  poster_id          uuid NOT NULL REFERENCES users (id),
  job_title          text NOT NULL,
  short_code         text NOT NULL,
  pay_amount_pesewas bigint NOT NULL,
  pay_unit           pay_unit NOT NULL,
  starts_at          timestamptz NOT NULL,
  duration_minutes   integer,
  location_text      text NOT NULL,
  accepted_at        timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT agreements_pay_positive CHECK (pay_amount_pesewas > 0),
  -- One agreement per worker per job.
  CONSTRAINT agreements_unique_worker_job UNIQUE (job_id, worker_id)
);

CREATE INDEX agreements_worker_idx ON agreements (worker_id, starts_at DESC);
CREATE INDEX agreements_poster_idx ON agreements (poster_id, starts_at DESC);
CREATE INDEX agreements_updated_idx ON agreements (updated_at, id);
