import { z, ZodError } from 'zod';
import { withTransaction, type Tx } from '../../platform/db/pool.ts';
import { runOnce, type OpOutcome } from '../../platform/idempotency.ts';
import { NotAllowed, NotCompleted, NotFound } from '../../platform/errors.ts';
import * as identity from '../../modules/identity/index.ts';
import * as jobs from '../../modules/jobs/index.ts';
import * as tasks from '../../modules/tasks/index.ts';
import * as payments from '../../modules/payments/index.ts';
import * as notifications from '../../modules/notifications/index.ts';
import type { Providers } from '../../platform/providers/index.ts';
import * as s from '../http/serializers.ts';
import { afterPayment, afterWorkerRegistered } from '../after-commit.ts';

/**
 * Offline op execution for `POST /v1/sync`.
 *
 * Every op type calls **the same module use case** its HTTP route calls
 * (AGENTS.md rule 3) — this file only parses the payload, checks the caller is
 * a party, and shapes the result. Each op runs in its **own transaction**
 * under its own idempotency key, so one rejection or one fault never undoes
 * another op in the batch (rules/sync-offline.md).
 */

export const syncOp = z.object({
  id: z.uuid(),
  type: z.enum(['APPLY', 'COMPLETE', 'PAID', 'REPORT', 'RATE', 'REGISTER_WORKER']),
  created_at: z.string().optional(),
  payload: z.record(z.string(), z.unknown()),
});
export type SyncOp = z.infer<typeof syncOp>;

export type SyncResult = {
  id: string;
  status: 'ok' | 'rejected';
  reason?: string;
  entity_type?: 'application' | 'completion' | 'report' | 'rating' | 'user';
  entity?: Record<string, unknown>;
};

const payloads = {
  APPLY: z.object({
    job_id: z.uuid(),
    message: z.string().max(280).optional(),
    channel: z.enum(['android', 'ios', 'agent']).optional(),
  }),
  COMPLETE: z.object({ agreement_id: z.uuid() }),
  PAID: z.object({
    agreement_id: z.uuid(),
    declaration: z.enum(['marked_paid', 'confirmed_received', 'not_received']),
  }),
  REPORT: z.object({
    agreement_id: z.uuid(),
    type: z.enum(['no_show', 'not_paid', 'unsafe', 'other']),
    details: z.string().max(2000).optional(),
  }),
  RATE: z.object({
    agreement_id: z.uuid(),
    stars: z.number().int().min(1).max(5),
    comment: z.string().max(500).optional(),
  }),
  // Validated in full by identity.registerWorker; parsed here so a malformed
  // payload is a VALIDATION_FAILED like every other type.
  REGISTER_WORKER: z.object({
    phone: z.string(),
    name: z.string(),
    area: z.string(),
    categories: z.array(z.string()),
    consent: z.boolean(),
  }),
};

/** Load an agreement inside the op's transaction and check the caller is a party. */
async function partyAgreement(tx: Tx, agreementId: string, userId: string) {
  const a = await jobs.getAgreement(tx, agreementId);
  if (!a) throw new NotFound('That agreement no longer exists.');
  if (a.worker_id !== userId && a.poster_id !== userId) {
    throw new NotAllowed('You are not part of this agreement.');
  }
  return a;
}

/** Current completion state, serialised the same way the HTTP routes do. */
async function completionEntity(tx: Tx, agreementId: string) {
  const c = await tasks.getCompletion(tx, agreementId);
  const open = await tasks.hasOpenReport(tx, agreementId);
  return s.completion(c, open) ?? null;
}

/**
 * The work for one op, run inside `runOnce`. Returns the wire-format entity,
 * which is what gets stored — so a replay returns exactly the same bytes.
 */
async function work(
  tx: Tx,
  op: SyncOp,
  userId: string,
): Promise<{ entity_type: NonNullable<SyncResult['entity_type']>; entity: unknown }> {
  switch (op.type) {
    case 'APPLY': {
      const p = payloads.APPLY.parse(op.payload);
      const user = await identity.getUser(tx, userId);
      if (!user) throw new NotFound();
      const app = await jobs.applyToJob(tx, {
        // The op id doubles as the application id, so the row created offline
        // keeps its identity on the server (rules/sync-offline.md).
        applicationId: op.id,
        jobId: p.job_id,
        workerId: user.id,
        channel: p.channel ?? 'android',
        message: p.message,
        workerTier: user.verification_tier,
      });
      return { entity_type: 'application', entity: s.application(app) };
    }

    case 'COMPLETE': {
      const p = payloads.COMPLETE.parse(op.payload);
      const a = await partyAgreement(tx, p.agreement_id, userId);
      await tasks.confirmDone(tx, {
        agreementId: a.id,
        actorId: userId,
        workerId: a.worker_id,
        posterId: a.poster_id,
      });
      return { entity_type: 'completion', entity: await completionEntity(tx, a.id) };
    }

    case 'PAID': {
      const p = payloads.PAID.parse(op.payload);
      const a = await partyAgreement(tx, p.agreement_id, userId);
      await payments.recordPayment(tx, {
        agreementId: a.id,
        actorId: userId,
        declaration: p.declaration,
        workerId: a.worker_id,
        posterId: a.poster_id,
      });
      return { entity_type: 'completion', entity: await completionEntity(tx, a.id) };
    }

    case 'REPORT': {
      const p = payloads.REPORT.parse(op.payload);
      const a = await partyAgreement(tx, p.agreement_id, userId);
      const report = await tasks.openReport(tx, {
        reportId: op.id,
        agreementId: a.id,
        reporterId: userId,
        type: p.type,
        details: p.details,
        workerId: a.worker_id,
        posterId: a.poster_id,
      });
      return { entity_type: 'report', entity: s.report(report) };
    }

    case 'RATE': {
      const p = payloads.RATE.parse(op.payload);
      const a = await partyAgreement(tx, p.agreement_id, userId);
      const c = await tasks.getCompletion(tx, a.id);
      if (!c?.worker_confirmed_at || !c?.poster_confirmed_at) throw new NotCompleted();
      const rating = await notifications.rate(tx, {
        agreementId: a.id,
        raterId: userId,
        rateeId: userId === a.worker_id ? a.poster_id : a.worker_id,
        stars: p.stars,
        comment: p.comment,
      });
      return { entity_type: 'rating', entity: s.rating(rating) };
    }

    case 'REGISTER_WORKER': {
      const p = payloads.REGISTER_WORKER.parse(op.payload);
      // The op id becomes the user id, so the agent's local row keeps its
      // identity, as applications and reports do.
      const worker = await identity.registerWorker(tx, {
        id: op.id,
        agentId: userId,
        phone: p.phone,
        name: p.name,
        area: p.area,
        categories: p.categories as never,
        consent: p.consent,
      });
      return { entity_type: 'user', entity: s.registeredWorker(worker) };
    }
  }
}

/**
 * Run one op. Never throws for an expected outcome: domain errors and bad
 * payloads become `rejected`. A genuine fault (database down) does throw —
 * the batch then fails with 500, the client keeps every op in its outbox, and
 * the retry replays the ops that already committed from `sync_ops`.
 */
export async function runSyncOp(op: SyncOp, userId: string, providers: Providers): Promise<SyncResult> {
  let outcome: OpOutcome<{ entity_type: NonNullable<SyncResult['entity_type']>; entity: unknown }>;
  try {
    outcome = await withTransaction((tx) =>
      runOnce(tx, { key: op.id, userId, opType: op.type }, (t) => work(t, op, userId)),
    );
  } catch (err) {
    // A malformed payload will never succeed, however often it is retried.
    // It is not recorded in sync_ops, but it is still a final answer, so the
    // client can clear it and tell the user.
    if (err instanceof ZodError) return { id: op.id, status: 'rejected', reason: 'VALIDATION_FAILED' };
    throw err;
  }

  if (outcome.status === 'rejected') return { id: op.id, status: 'rejected', reason: outcome.reason };

  // Same notifications the HTTP routes send. Safe on a replay: each send is
  // keyed on its event and goes out once (notification_log).
  await notifyAfter(op, userId, providers);

  return {
    id: op.id,
    status: 'ok',
    entity_type: outcome.result.entity_type,
    ...(outcome.result.entity ? { entity: outcome.result.entity as Record<string, unknown> } : {}),
  };
}

async function notifyAfter(op: SyncOp, userId: string, providers: Providers): Promise<void> {
  if (op.type === 'PAID') {
    const p = payloads.PAID.parse(op.payload);
    const a = await withTransaction((tx) => jobs.getAgreement(tx, p.agreement_id));
    if (a) await afterPayment(providers, a, p.declaration);
  } else if (op.type === 'REGISTER_WORKER') {
    const worker = await withTransaction((tx) => identity.getUser(tx, op.id));
    if (worker) await afterWorkerRegistered(providers, worker, userId);
  }
}
