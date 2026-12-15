import { withTransaction } from '../platform/db/pool.ts';
import type { Providers } from '../platform/providers/index.ts';
import { logger } from '../platform/log.ts';
import { config } from '../platform/config.ts';
import * as identity from '../modules/identity/index.ts';
import * as jobs from '../modules/jobs/index.ts';
import * as tasks from '../modules/tasks/index.ts';
import * as notifications from '../modules/notifications/index.ts';

/**
 * Notifications that follow a committed business write.
 *
 * Shared by every channel, so an acceptance sends the same SMS and push whether
 * the poster pressed a button on the web, a phone synced it, or it came over
 * USSD (AGENTS.md rule 3). Each runs in its own transaction **after** the write
 * committed and never throws: a failed SMS must not turn a recorded acceptance
 * into an error response (ADR-001 §2.3).
 */

async function safely(what: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    logger.warn({ event: 'notify.after_commit_failed', what, err: String(err) }, 'notification skipped');
  }
}

export function afterAccepted(providers: Providers, agreement: jobs.Agreement) {
  return safely('accepted', () =>
    withTransaction(async (tx) => {
      const worker = await identity.getUser(tx, agreement.worker_id);
      if (!worker) return;
      await notifications.notify(tx, providers, {
        eventKey: `accept:${agreement.id}`,
        event: {
          kind: 'application_accepted',
          to: { userId: worker.id, phone: worker.phone },
          jobTitle: agreement.job_title,
          shortCode: agreement.short_code,
          startsAt: new Date(agreement.starts_at),
          area: agreement.location_text,
          payPesewas: Number(agreement.pay_amount_pesewas),
          payUnit: agreement.pay_unit,
        },
      });
    }),
  );
}

export function afterRejected(providers: Providers, application: jobs.Application) {
  return safely('rejected', () =>
    withTransaction(async (tx) => {
      const worker = await identity.getUser(tx, application.worker_id);
      const job = await jobs.getJob(tx, application.job_id);
      if (!worker || !job) return;
      await notifications.notify(tx, providers, {
        eventKey: `reject:${application.id}`,
        event: { kind: 'application_rejected', to: { userId: worker.id, phone: worker.phone }, jobTitle: job.title },
      });
    }),
  );
}

/** Only the poster's "marked paid" tells the worker; the worker's own replies do not echo back. */
export function afterPayment(providers: Providers, agreement: jobs.Agreement, declaration: string) {
  if (declaration !== 'marked_paid') return Promise.resolve();
  return safely('paid', () =>
    withTransaction(async (tx) => {
      const worker = await identity.getUser(tx, agreement.worker_id);
      if (!worker) return;
      await notifications.notify(tx, providers, {
        eventKey: `paid:${agreement.id}`,
        event: { kind: 'payment_marked', to: { userId: worker.id, phone: worker.phone }, jobTitle: agreement.job_title },
      });
    }),
  );
}

export function afterReportResolved(providers: Providers, report: tasks.Report) {
  return safely('report_resolved', () =>
    withTransaction(async (tx) => {
      const reporter = await identity.getUser(tx, report.reporter_id);
      if (!reporter) return;
      await notifications.notify(tx, providers, {
        eventKey: `resolved:${report.id}`,
        event: {
          kind: 'report_resolved',
          to: { userId: reporter.id, phone: reporter.phone },
          resolution: report.resolution ?? '',
        },
      });
    }),
  );
}

export function afterWorkerRegistered(providers: Providers, worker: identity.User, agentId: string) {
  return safely('worker_registered', () =>
    withTransaction(async (tx) => {
      const agent = await identity.getUser(tx, agentId);
      await notifications.notify(tx, providers, {
        eventKey: `registered:${worker.id}`,
        event: {
          kind: 'worker_registered',
          to: { userId: worker.id, phone: worker.phone },
          agentName: agent?.name ?? 'A WERK agent',
        },
      });
    }),
  );
}

/**
 * Send a sign-in code by SMS. SMS only, never push: the code must reach the
 * phone number being proven, not whichever device holds a session.
 */
export function afterOtpRequested(providers: Providers, phone: string, code: string) {
  return safely('otp', () =>
    withTransaction(async (tx) => {
      const user = await identity.getUserByPhone(tx, phone);
      await notifications.notify(tx, { sms: providers.sms }, {
        // Each request is its own send; a retry of the same request asks for a new code anyway.
        eventKey: `otp:${crypto.randomUUID()}`,
        event: {
          kind: 'otp',
          to: { userId: user?.id ?? null, phone },
          code,
          ttlMinutes: Math.round(config().OTP_TTL_SECONDS / 60),
        },
      });
    }),
  );
}
