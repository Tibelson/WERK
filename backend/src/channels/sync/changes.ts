import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { ValidationFailed } from '../../platform/errors.ts';
import * as identity from '../../modules/identity/index.ts';
import * as jobs from '../../modules/jobs/index.ts';
import * as tasks from '../../modules/tasks/index.ts';
import * as notifications from '../../modules/notifications/index.ts';
import * as s from '../http/serializers.ts';

/**
 * `GET /v1/sync/changes`: what changed for this user since a cursor.
 *
 * The cursor is opaque to clients (never a client clock — skew on a cheap
 * phone would silently drop rows). Inside it is one keyset position per feed:
 * jobs, applications, agreements and completions each page independently, so
 * a burst of job changes never hides an agreement change behind it.
 *
 * Completion changes are reported as their agreement, because the contract
 * nests completion state inside `Agreement` — a phone learns that the other
 * side confirmed through the agreement row it already holds.
 */

const position = z.object({ t: z.string(), id: z.uuid() }).nullable();
const cursorShape = z.object({
  v: z.literal(1),
  j: position,
  a: position,
  g: position,
  c: position,
});
type Cursor = z.infer<typeof cursorShape>;

const EMPTY: Cursor = { v: 1, j: null, a: null, g: null, c: null };

export function decodeCursor(raw: string | undefined): Cursor {
  if (!raw) return EMPTY;
  try {
    return cursorShape.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch {
    throw new ValidationFailed('That sync cursor is not valid. Pull again without one.', 'since');
  }
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** Keep the previous position when a feed returned nothing new. */
function last<T extends { feed_t: string }>(
  rows: T[],
  id: (r: T) => string,
  prev: Cursor['j'],
): Cursor['j'] {
  const r = rows.at(-1);
  return r ? { t: r.feed_t, id: id(r) } : prev;
}

export async function pullChanges(tx: Tx, userId: string, since: string | undefined, limit: number) {
  const cur = decodeCursor(since);

  // Sequential: one transaction is one connection, which runs one query at a time.
  const jobRows = await jobs.listJobsChanged(tx, userId, cur.j, limit);
  const appRows = await jobs.listApplicationsChanged(tx, userId, cur.a, limit);
  const agreementRows = await jobs.listAgreementsChanged(tx, userId, cur.g, limit);
  const myAgreementIds = await jobs.listAgreementIdsForUser(tx, userId);
  const completionRows = await tasks.listCompletionsChanged(tx, myAgreementIds, cur.c, limit);

  // ── jobs ──
  const jobItems = [];
  for (const job of jobRows) {
    const accepted = await jobs.countAccepted(tx, job.id);
    // The poster lets a poster's phone tell its own jobs from the open ones offline.
    const poster = await identity.getUser(tx, job.poster_id);
    jobItems.push(
      s.jobFull(job, {
        slotsRemaining: Math.max(0, job.slots - accepted),
        poster,
        posterVerified: poster?.verification_tier === 'id_verified',
      }),
    );
  }

  // ── applications ──
  const applicationItems = [];
  for (const app of appRows) {
    const ag = await jobs.getAgreementByApplication(tx, app.id);
    applicationItems.push(s.application(app, ag?.id ?? null));
  }

  // ── agreements: changed rows plus agreements whose completion changed ──
  const agreementIds = new Set(agreementRows.map((a) => a.id));
  for (const c of completionRows) agreementIds.add(c.agreement_id);

  const agreementItems = [];
  for (const id of agreementIds) {
    const a = await jobs.getAgreement(tx, id);
    if (!a) continue;
    const c = await tasks.getCompletion(tx, a.id);
    const open = await tasks.hasOpenReport(tx, a.id);
    // Both parties may call each other once accepted; the same rule as
    // GET /agreements/{id}, so the call button works offline.
    const other = await identity.getUser(tx, userId === a.worker_id ? a.poster_id : a.worker_id);
    agreementItems.push(
      s.agreement(a, {
        completion: s.completion(c, open),
        contactPhone: other?.phone ?? null,
        canRate:
          !!(c?.worker_confirmed_at && c?.poster_confirmed_at) && !(await notifications.hasRated(tx, a.id, userId)),
      }),
    );
  }

  const next: Cursor = {
    v: 1,
    j: last(jobRows, (r) => r.id, cur.j),
    a: last(appRows, (r) => r.id, cur.a),
    g: last(agreementRows, (r) => r.id, cur.g),
    c: last(completionRows, (r) => r.agreement_id, cur.c),
  };

  const hasMore = [jobRows, appRows, agreementRows, completionRows].some((rows) => rows.length === limit);

  return {
    jobs: jobItems,
    applications: applicationItems,
    agreements: agreementItems,
    next_cursor: encodeCursor(next),
    has_more: hasMore,
  };
}
