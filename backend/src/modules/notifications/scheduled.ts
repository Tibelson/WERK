import type { Tx } from '../../platform/db/pool.ts';
import type { PagePosition } from '../../platform/db/keyset.ts';
import type { Providers } from '../../platform/providers/index.ts';
import { config } from '../../platform/config.ts';
import { withProviderTimeout } from '../../platform/providers/timeout.ts';
import * as jobs from '../jobs/index.ts';
import * as tasks from '../tasks/index.ts';
import * as identity from '../identity/index.ts';
import * as repo from './repo.ts';

type Transaction = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
const hour = 60 * 60 * 1000;

function schedule(agreement: jobs.Agreement, kind: repo.ScheduledNotification['kind']) {
  const start = agreement.starts_at.getTime();
  if (kind === 'job_reminder')
    return { due_at: new Date(start - 2 * hour), expires_at: new Date(start) };
  if (agreement.duration_minutes === null) return null;
  const end = start + agreement.duration_minutes * 60_000;
  return { due_at: new Date(end + 48 * hour), expires_at: new Date(end + 7 * 24 * hour) };
}

/** Called after acceptance has committed, including old agreements after a restart. */
async function enqueueBatch(tx: Tx, now: Date, after: PagePosition | null) {
  const batch = await jobs.listReminderCandidates(tx, now, after, 100);
  for (const agreement of batch) {
    const kind = agreement.starts_at > now ? 'job_reminder' : 'completion_prompt';
    const window = schedule(agreement, kind);
    if (!window || now < window.due_at || now >= window.expires_at) continue;
    const completion = await tasks.getCompletion(tx, agreement.id);
    if (await tasks.hasOpenReport(tx, agreement.id)) continue;
    const recipients =
      kind === 'job_reminder'
        ? completion?.worker_confirmed_at
          ? []
          : [agreement.worker_id]
        : [
            ...(!completion?.worker_confirmed_at ? [agreement.worker_id] : []),
            ...(!completion?.poster_confirmed_at ? [agreement.poster_id] : []),
          ];
    for (const recipient_id of recipients) {
      await repo.enqueueScheduled(tx, {
        agreement_id: agreement.id,
        recipient_id,
        kind,
        ...window,
      });
    }
  }
  const last = batch.at(-1);
  return batch.length === 100 && last ? { t: last.page_t, id: last.id } : null;
}

/** Recheck business state before EVERY attempt, not just when the row was queued. */
async function prepare(tx: Tx, row: repo.ScheduledNotification, now: Date) {
  const agreement = await jobs.getAgreement(tx, row.agreement_id);
  if (!agreement) return null;
  const job = await jobs.getJob(tx, agreement.job_id);
  if (!job || job.status === 'cancelled') return null;
  const window = schedule(agreement, row.kind);
  if (!window || now < window.due_at || now >= window.expires_at) return null;
  const isWorker = row.recipient_id === agreement.worker_id;
  if (!isWorker && row.recipient_id !== agreement.poster_id) return null;
  if (row.kind === 'job_reminder' && !isWorker) return null;
  const completion = await tasks.getCompletion(tx, agreement.id);
  if (isWorker ? completion?.worker_confirmed_at : completion?.poster_confirmed_at) return null;
  if (await tasks.hasOpenReport(tx, agreement.id)) return null;
  const user = await identity.getUser(tx, row.recipient_id);
  if (!user?.phone || user.deleted_at || (user.created_via === 'agent' && !user.confirmed_at))
    return null;

  // All interpolated content stays in GSM-7's one-septet ASCII subset.
  // Titles/locations may contain Unicode, so short codes identify the job instead.
  const code = agreement.short_code;
  const dial = config().USSD_CODE;
  const when = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Accra',
    hourCycle: 'h23',
  }).format(agreement.starts_at);
  const body =
    row.kind === 'job_reminder'
      ? `WERK: Job ${code} starts ${when} Ghana time. Check your agreement for the location. Need help? Dial ${dial}.`
      : isWorker
        ? `WERK: Have you finished job ${code}? Confirm work done in the app or dial ${dial}, option 3. Report a problem if needed. Only confirm if done.`
        : `WERK: Has job ${code} finished? Open WERK on the web or in the app to confirm the work, or report a problem. Only confirm if done.`;
  return { to: user.phone, body };
}

/**
 * Durable scheduler entry point. Transaction ownership is injected so provider
 * calls cannot accidentally run inside a database transaction. Each tick scans
 * in bounded pages and sends at most 100 messages. Repeat ticks/restarts share
 * the same unique event keys; concurrent workers use expiring database leases.
 */
export async function runScheduledNotifications(
  transaction: Transaction,
  providers: Pick<Providers, 'sms'>,
  clock: () => Date = () => new Date(),
  shouldStop: () => boolean = () => false,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const scanTime = clock();
  let after: PagePosition | null = null;
  do {
    after = await transaction((tx) => enqueueBatch(tx, scanTime, after));
  } while (after && !shouldStop());

  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (let i = 0; i < 100; i += 1) {
    if (shouldStop()) break;
    const row = await transaction((tx) => repo.claimScheduled(tx, clock()));
    if (!row) break;
    const message = await transaction((tx) => prepare(tx, row, clock()));
    let outcome: 'sent' | 'skipped' | 'failed' = 'skipped';
    if (message) {
      try {
        await withProviderTimeout(providers.sms.send(message));
        outcome = 'sent';
      } catch {
        // Never persist raw provider errors: they can contain phones or credentials.
        outcome = 'failed';
      }
    }
    await transaction((tx) => repo.finishScheduled(tx, row, outcome, clock()));
    counts[outcome] += 1;
  }
  return counts;
}
