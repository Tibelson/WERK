import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { NotFound, NotAllowed, ReportOpen, AccountHasActiveWork } from '../../platform/errors.ts';
import * as jobs from '../jobs/index.ts';
import * as repo from './repo.ts';

/**
 * Public API of the TASKS module (completions, reports).
 *
 * Owns two-sided completion and the dispute queue. It never reads the jobs
 * module's tables: the caller passes in the agreement's participants, which it
 * obtained from `jobs.getAgreement` (rules/backend-modules.md).
 */

export type { Completion, Report } from './repo.ts';
export { listAgreementsByState } from './use-cases/list-agreements-by-state.ts';

const confirmInput = z.object({
  agreementId: z.uuid(),
  actorId: z.uuid(),
  workerId: z.uuid(),
  posterId: z.uuid(),
});

/**
 * Confirm the work is done.
 *
 * Completion requires **both** sides. The agreement is complete only when the
 * second confirmation lands (architecture.md §5), and nothing can be confirmed
 * while a report is open — the dispute has to be settled first.
 */
export async function confirmDone(
  tx: Tx,
  raw: z.input<typeof confirmInput>,
): Promise<repo.Completion> {
  const i = confirmInput.parse(raw);

  const side =
    i.actorId === i.workerId ? 'worker' : i.actorId === i.posterId ? 'poster' : null;
  if (!side) throw new NotAllowed('You are not part of this agreement.');

  await repo.ensureCompletion(tx, i.agreementId);
  if (await repo.hasOpenReport(tx, i.agreementId)) throw new ReportOpen();

  return repo.setConfirmed(tx, i.agreementId, side);
}

const reportInput = z.object({
  reportId: z.uuid(),
  agreementId: z.uuid(),
  reporterId: z.uuid(),
  type: z.enum(['no_show', 'not_paid', 'unsafe', 'other']),
  details: z.string().max(2000).optional(),
  workerId: z.uuid(),
  posterId: z.uuid(),
});

/**
 * Open a report.
 *
 * **Always accepted** — never rejected by sync conflict policy
 * (rules/sync-offline.md). Someone reporting that they were not paid, from a
 * patchy connection, must not have that report dropped.
 */
export async function openReport(tx: Tx, raw: z.input<typeof reportInput>): Promise<repo.Report> {
  const i = reportInput.parse(raw);
  if (i.reporterId !== i.workerId && i.reporterId !== i.posterId) {
    throw new NotAllowed('You are not part of this agreement.');
  }
  await repo.ensureCompletion(tx, i.agreementId);
  return repo.insertReport(tx, {
    id: i.reportId,
    agreement_id: i.agreementId,
    reporter_id: i.reporterId,
    type: i.type,
    details: i.details ?? null,
  });
}

/** Open a report on the system's behalf, e.g. an automatic payment mismatch. */
export async function openSystemReport(
  tx: Tx,
  args: {
    agreementId: string;
    reporterId: string;
    type: repo.Report['type'];
    details: string;
  },
): Promise<repo.Report> {
  const existing = await repo.findOpenReportOfType(tx, args.agreementId, args.type);
  if (existing) return existing;
  await repo.ensureCompletion(tx, args.agreementId);
  return repo.insertReport(tx, {
    id: crypto.randomUUID(),
    agreement_id: args.agreementId,
    reporter_id: args.reporterId,
    type: args.type,
    details: args.details,
  });
}

export async function resolveReport(
  tx: Tx,
  args: { reportId: string; resolution: string; adminId: string },
): Promise<repo.Report> {
  const report = await repo.findReport(tx, args.reportId);
  if (!report) throw new NotFound('That report no longer exists.');
  if (report.status === 'resolved') return report;
  return repo.resolveReportRow(tx, args.reportId, args.resolution, args.adminId);
}

export {
  findCompletion as getCompletion,
  hasOpenReport,
  listReports,
  ensureCompletion,
  setPaymentTimestamp,
  findReport as getReport,
  listCompletionsChanged,
  type CompletionFeedPosition,
} from './repo.ts';

// ───────────────────────────── account deletion ─────────────────────────────

/** How far back an unconfirmed agreement still counts as unfinished work. */
const ACTIVE_WINDOW_MS = 14 * 24 * 60 * 60_000;

/**
 * May this user delete their account? Not while they have accepted work the
 * other party still depends on: an agreement with an open report, or one that
 * is not yet confirmed by both sides and started in the last 14 days or later.
 * (An agreement abandoned unconfirmed for longer must not block erasure
 * forever.) Throws `AccountHasActiveWork` when they may not.
 */
export async function assertNoActiveWork(tx: Tx, userId: string): Promise<void> {
  const ids = await jobs.listAgreementIdsForUser(tx, userId);
  const cutoff = Date.now() - ACTIVE_WINDOW_MS;
  for (const id of ids) {
    if (await repo.hasOpenReport(tx, id)) throw new AccountHasActiveWork();
    const c = await repo.findCompletion(tx, id);
    if (c?.worker_confirmed_at && c?.poster_confirmed_at) continue;
    const a = await jobs.getAgreement(tx, id);
    if (a && new Date(a.starts_at).getTime() >= cutoff) throw new AccountHasActiveWork();
  }
}
