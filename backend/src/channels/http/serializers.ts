import type * as jobs from '../../modules/jobs/index.ts';
import type * as identity from '../../modules/identity/index.ts';
import type * as tasks from '../../modules/tasks/index.ts';
import { maskPhone } from '../../platform/log.ts';

/**
 * Shape module output into the wire format defined by `openapi.yaml`.
 *
 * Kept here, in the channel, so the modules are not shaped by one transport —
 * USSD and sync reuse the same use cases with different serialisation.
 *
 * These functions are also the privacy boundary: a field that must never reach
 * a client (ID number hash, image key, phone of another user) simply has no
 * line here.
 */

/**
 * Dates reach this layer in two shapes.
 *
 * A direct module call returns `Date` objects from pg. A result replayed
 * through `runOnce` comes back out of jsonb, where every Date is already an
 * ISO string. Both are valid inputs here, so the seam is handled once rather
 * than crashing on whichever path the request happened to take.
 */
function iso(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  return typeof value === 'string' ? value : value.toISOString();
}

/**
 * The same record after a JSON round-trip: every `Date` is an ISO string.
 * Serializers accept either, because a replayed idempotent result arrives in
 * this shape while a fresh module call arrives with real Dates.
 */
type Jsonified<T> = { [K in keyof T]: T[K] extends Date ? Date | string : T[K] };

export function jobCompact(job: Jsonified<jobs.Job>, posterVerified = false) {
  return {
    id: job.id,
    title: job.title,
    category: job.category,
    pay_amount_pesewas: job.pay_amount_pesewas,
    pay_unit: job.pay_unit,
    area: job.area,
    starts_at: iso(job.starts_at)!,
    slots_remaining: 0, // replaced by the route, which knows the accepted count
    poster_verified: posterVerified,
    short_code: job.short_code,
  };
}

export function jobFull(
  job: Jsonified<jobs.Job>,
  extras: { slotsRemaining: number; poster?: identity.User | null; posterVerified?: boolean },
) {
  return {
    id: job.id,
    title: job.title,
    category: job.category,
    description: job.description ?? undefined,
    pay_amount_pesewas: job.pay_amount_pesewas,
    pay_unit: job.pay_unit,
    area: job.area,
    landmark: job.landmark ?? undefined,
    gps_address: job.gps_address ?? undefined,
    starts_at: iso(job.starts_at)!,
    duration_minutes: job.duration_minutes ?? undefined,
    slots: job.slots,
    slots_remaining: extras.slotsRemaining,
    requirements: job.requirements ?? undefined,
    requires_verified_worker: job.requires_verified_worker,
    status: job.status,
    short_code: job.short_code,
    poster: extras.poster
      ? {
          id: extras.poster.id,
          // The poster's own name, never their phone number.
          display_name: extras.poster.deleted_at ? 'Deleted user' : (extras.poster.name ?? 'WERK poster'),
          type: 'individual' as const,
          verified: extras.posterVerified ?? false,
        }
      : undefined,
    created_at: iso(job.created_at)!,
    updated_at: iso(job.updated_at)!,
  };
}

export function application(app: Jsonified<jobs.Application>, agreementId?: string | null) {
  return {
    id: app.id,
    job_id: app.job_id,
    worker_id: app.worker_id,
    status: app.status,
    channel: app.channel,
    message: app.message ?? undefined,
    agreement_id: agreementId ?? null,
    created_at: iso(app.created_at)!,
  };
}

/**
 * An applicant as the poster sees them.
 *
 * Deliberately no phone number, no ID data: a poster gets what they need to
 * choose a worker and nothing more (privacy-review skill).
 */
export function applicant(
  app: Jsonified<jobs.Application>,
  user: identity.User,
  stats: { rating_avg: number | null; jobs_completed: number } | null,
) {
  return {
    application_id: app.id,
    worker_id: app.worker_id,
    name: user.deleted_at ? 'Deleted user' : (user.name ?? 'Worker'),
    status: app.status,
    verification_tier: user.verification_tier,
    rating_avg: stats?.rating_avg ?? null,
    jobs_completed: stats?.jobs_completed ?? 0,
    message: app.message ?? undefined,
    applied_at: iso(app.created_at)!,
  };
}

export function completion(c: Jsonified<tasks.Completion> | null, hasOpenReport: boolean) {
  if (!c) return undefined;
  return {
    agreement_id: c.agreement_id,
    worker_confirmed_at: iso(c.worker_confirmed_at),
    poster_confirmed_at: iso(c.poster_confirmed_at),
    poster_marked_paid_at: iso(c.poster_marked_paid_at),
    worker_confirmed_paid_at: iso(c.worker_confirmed_paid_at),
    is_complete: !!(c.worker_confirmed_at && c.poster_confirmed_at),
    has_open_report: hasOpenReport,
  };
}

export function agreement(
  a: Jsonified<jobs.Agreement>,
  extras: {
    completion?: ReturnType<typeof completion>;
    contactPhone?: string | null;
    canRate?: boolean;
  } = {},
) {
  return {
    id: a.id,
    job_id: a.job_id,
    worker_id: a.worker_id,
    poster_id: a.poster_id,
    job_title: a.job_title,
    short_code: a.short_code,
    pay_amount_pesewas: a.pay_amount_pesewas,
    pay_unit: a.pay_unit,
    starts_at: iso(a.starts_at)!,
    duration_minutes: a.duration_minutes ?? undefined,
    location_text: a.location_text,
    // Released only to the two parties, and only once accepted — that is what
    // makes a direct call possible without exposing numbers beforehand.
    contact_phone: extras.contactPhone ?? null,
    accepted_at: iso(a.accepted_at)!,
    completion: extras.completion,
    can_rate: extras.canRate ?? false,
  };
}

export function report(r: Jsonified<tasks.Report>) {
  return {
    id: r.id,
    agreement_id: r.agreement_id,
    reporter_id: r.reporter_id,
    type: r.type,
    details: r.details ?? undefined,
    status: r.status,
    resolution: r.resolution,
    created_at: iso(r.created_at)!,
    resolved_at: iso(r.resolved_at),
  };
}

/** No raw ID number and no image bytes ever leave the server. */
export function verification(v: Jsonified<identity.Verification>) {
  return {
    id: v.id,
    user_id: v.user_id,
    id_type: v.id_type,
    status: v.status,
    has_image: !!v.image_key,
    reviewed_by: v.reviewed_by,
    reviewed_at: iso(v.reviewed_at),
    reason: v.reason,
    created_at: iso(v.created_at)!,
  };
}

export function me(
  user: identity.User,
  stats: Partial<identity.WorkerStats> | null,
) {
  return {
    id: user.id,
    phone: user.phone,
    name: user.name ?? undefined,
    role: user.role,
    verification_tier: user.verification_tier,
    area: user.area ?? undefined,
    lang: user.lang,
    categories: stats?.categories ?? [],
    rating_avg: stats?.rating_avg == null ? null : Number(stats.rating_avg),
    jobs_completed: stats?.jobs_completed ?? 0,
    bio: stats?.bio ?? null,
  };
}

/**
 * A worker an agent registered. The phone is masked: an agent registers
 * people, it does not collect a contact list (privacy-review).
 */
export function registeredWorker(w: identity.User & { categories: string[] }) {
  return {
    id: w.id,
    name: w.name ?? '',
    phone_masked: maskPhone(w.phone),
    area: w.area ?? '',
    categories: w.categories,
    status: w.confirmed_at ? ('active' as const) : ('pending_confirmation' as const),
    created_at: iso(w.created_at)!,
  };
}

/**
 * A rating on the wire.
 *
 * Exists because returning the raw row sent `comment: null` where the contract
 * promises a string — a prism proxy validation caught it. Nulls become absent
 * fields here, which is what the contract actually describes.
 */
export function rating(r: {
  agreement_id: string;
  rater_id: string;
  ratee_id: string;
  stars: number;
  comment: string | null;
  created_at?: Date | string;
}) {
  return {
    agreement_id: r.agreement_id,
    rater_id: r.rater_id,
    ratee_id: r.ratee_id,
    stars: r.stars,
    comment: r.comment ?? undefined,
    created_at: iso(r.created_at) ?? undefined,
  };
}
