import { z } from 'zod';
import type { Tx } from '../../../platform/db/pool.ts';
import { NotFound, NotAllowed } from '../../../platform/errors.ts';
import * as repo from '../repo.ts';
import type { Application } from '../types.ts';

const input = z.object({
  applicationId: z.uuid(),
  actorId: z.uuid(),
});

export type DecideApplicationInput = z.input<typeof input>;

/** Poster declines an applicant. */
export async function rejectApplicant(tx: Tx, raw: DecideApplicationInput): Promise<Application> {
  const { applicationId, actorId } = input.parse(raw);

  const application = await repo.findApplication(tx, applicationId);
  if (!application) throw new NotFound('That application no longer exists.');

  const job = await repo.findJob(tx, application.job_id);
  if (!job) throw new NotFound('That job no longer exists.');
  if (job.poster_id !== actorId) throw new NotAllowed('This is not your job.');

  if (application.status === 'accepted') {
    // Undoing an acceptance would orphan an agreement the worker is relying on.
    throw new NotAllowed('You have already accepted this worker.');
  }
  if (application.status === 'rejected') return application;

  return repo.setApplicationStatus(tx, applicationId, 'rejected');
}

/** Worker withdraws, before acceptance. */
export async function withdrawApplication(
  tx: Tx,
  raw: DecideApplicationInput,
): Promise<Application> {
  const { applicationId, actorId } = input.parse(raw);

  const application = await repo.findApplication(tx, applicationId);
  if (!application) throw new NotFound('That application no longer exists.');
  if (application.worker_id !== actorId) throw new NotAllowed('That is not your application.');

  if (application.status === 'accepted') {
    throw new NotAllowed('You have already been accepted. Contact the poster instead.');
  }
  if (application.status === 'withdrawn') return application;

  return repo.setApplicationStatus(tx, applicationId, 'withdrawn');
}
