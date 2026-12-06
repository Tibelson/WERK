import { z } from 'zod';
import type { Tx } from '../../../platform/db/pool.ts';
import { NotFound, JobFilled, AlreadyApplied, NotAllowed } from '../../../platform/errors.ts';
import * as repo from '../repo.ts';
import type { Application } from '../types.ts';

const input = z.object({
  // The client's UUID, so an application created offline keeps its id when it
  // syncs (rules/sync-offline.md).
  applicationId: z.uuid(),
  jobId: z.uuid(),
  workerId: z.uuid(),
  channel: z.enum(['android', 'ios', 'web', 'ussd', 'agent']).default('web'),
  message: z.string().max(280).optional(),
  // Passed in by the caller, which asked identity for it. The jobs module must
  // not read identity's tables (rules/backend-modules.md).
  workerTier: z.enum(['phone', 'id_submitted', 'id_verified']),
});

export type ApplyToJobInput = z.input<typeof input>;

/**
 * Apply for a job.
 *
 * Reachable from offline sync, so it runs under an idempotency key and the
 * application id is the client's UUID. The `UNIQUE(job_id, worker_id)`
 * constraint is the real guard against a double application — the check below
 * is only for a clearer error.
 */
export async function applyToJob(tx: Tx, raw: ApplyToJobInput): Promise<Application> {
  const i = input.parse(raw);

  const job = await repo.findJob(tx, i.jobId);
  if (!job) throw new NotFound('That job no longer exists.');

  // Server-wins conflict policy: a job filled while the worker was offline
  // rejects the queued application with JOB_FILLED.
  if (job.status !== 'open') throw new JobFilled();

  if (job.requires_verified_worker && i.workerTier !== 'id_verified') {
    throw new NotAllowed('This job is only open to ID-verified workers.');
  }

  const existing = await repo.findApplicationByWorker(tx, i.jobId, i.workerId);
  if (existing) throw new AlreadyApplied();

  return repo.insertApplication(tx, {
    id: i.applicationId,
    job_id: i.jobId,
    worker_id: i.workerId,
    channel: i.channel,
    message: i.message ?? null,
  });
}
