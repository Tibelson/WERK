import { z } from 'zod';
import type { Tx } from '../../../platform/db/pool.ts';
import { NotFound, NotAllowed, SlotsFull } from '../../../platform/errors.ts';
import * as repo from '../repo.ts';
import type { Agreement } from '../types.ts';

const input = z.object({
  applicationId: z.uuid(),
  posterId: z.uuid(),
});

export type AcceptApplicantInput = z.input<typeof input>;

/**
 * Accept an applicant into a slot.
 *
 * The single most important correctness rule in WERK (ADR-001 §2.1): two
 * workers must never be accepted into the same slot, no matter which channel
 * they arrive through or how many retries happen.
 *
 * The guarantee comes from `SELECT ... FOR UPDATE` on the **job row**. Two
 * concurrent acceptances serialise on that lock, so the count taken after it
 * can be trusted. Counting without the lock — or locking the application row
 * instead — looks correct and fails under load, because both transactions read
 * the same pre-update count.
 *
 * Caller must supply the transaction: the lock, the count, the status change
 * and the agreement must commit together or not at all.
 */
export async function acceptApplicant(tx: Tx, raw: AcceptApplicantInput): Promise<Agreement> {
  const { applicationId, posterId } = input.parse(raw);

  const application = await repo.findApplication(tx, applicationId);
  if (!application) throw new NotFound('That application no longer exists.');

  // Take the lock before reading anything that the decision depends on.
  const job = await repo.lockJob(tx, application.job_id);
  if (!job) throw new NotFound('That job no longer exists.');
  if (job.poster_id !== posterId) throw new NotAllowed('This is not your job.');

  // Idempotent in its own right: re-accepting an already-accepted applicant
  // returns the existing agreement rather than creating a second one.
  if (application.status === 'accepted') {
    const existing = await repo.findAgreementByApplication(tx, applicationId);
    if (existing) return existing;
  }
  if (application.status === 'rejected' || application.status === 'withdrawn') {
    throw new NotAllowed('That applicant is no longer available.');
  }

  const accepted = await repo.countAccepted(tx, job.id);
  if (accepted >= job.slots) throw new SlotsFull();

  await repo.setApplicationStatus(tx, applicationId, 'accepted');

  // Freeze the terms. These are copied, never joined back to the job, because
  // the job can be edited afterwards and the agreement is the dispute record.
  const agreement = await repo.insertAgreement(tx, {
    id: crypto.randomUUID(),
    job_id: job.id,
    application_id: application.id,
    worker_id: application.worker_id,
    poster_id: job.poster_id,
    job_title: job.title,
    short_code: job.short_code,
    pay_amount_pesewas: job.pay_amount_pesewas,
    pay_unit: job.pay_unit,
    starts_at: job.starts_at,
    duration_minutes: job.duration_minutes,
    location_text: job.landmark ? `${job.area} — ${job.landmark}` : job.area,
  });

  // Close the job once the last slot goes, so it stops appearing in browse.
  if (accepted + 1 >= job.slots) await repo.markJobFilled(tx, job.id);

  return agreement;
}
