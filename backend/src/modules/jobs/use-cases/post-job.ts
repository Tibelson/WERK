import { z } from 'zod';
import type { Tx } from '../../../platform/db/pool.ts';
import { ValidationFailed } from '../../../platform/errors.ts';
import * as repo from '../repo.ts';
import type { Job } from '../types.ts';

const input = z.object({
  posterId: z.uuid(),
  title: z.string().trim().min(3).max(120),
  category: z.enum([
    'hospitality', 'events', 'retail', 'cleaning',
    'moving', 'errands', 'stocktaking', 'other',
  ]),
  description: z.string().max(2000).optional(),
  // Integer pesewas. A float here means cedis leaked in from a client
  // (AGENTS.md rule 1), so it is rejected rather than rounded.
  payAmountPesewas: z.number().int().positive(),
  payUnit: z.enum(['hour', 'shift', 'task']),
  area: z.string().trim().min(2).max(120),
  landmark: z.string().max(200).optional(),
  gpsAddress: z.string().max(40).optional(),
  startsAt: z.coerce.date(),
  durationMinutes: z.number().int().min(15).optional(),
  slots: z.number().int().min(1).max(50),
  requirements: z.string().max(500).optional(),
  requiresVerifiedWorker: z.boolean().default(false),
});

export type PostJobInput = z.input<typeof input>;

/**
 * Generate the USSD short code, e.g. J4821.
 *
 * Four digits is 9000 codes. That is plenty for a course demo but would
 * collide at real scale — retry on collision now, widen the format later.
 */
async function allocateShortCode(tx: Tx): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `J${String(1000 + Math.floor(Math.random() * 9000))}`;
    if (!(await repo.shortCodeExists(tx, code))) return code;
  }
  throw new Error('could not allocate a free short code after 20 attempts');
}

export async function postJob(tx: Tx, raw: PostJobInput): Promise<Job> {
  const i = input.parse(raw);

  // A job that starts in the past cannot be filled, and silently accepting one
  // produces a listing nobody can work.
  if (i.startsAt.getTime() < Date.now() - 60_000) {
    throw new ValidationFailed('The start time is in the past.', 'starts_at');
  }

  return repo.insertJob(tx, {
    id: crypto.randomUUID(),
    poster_id: i.posterId,
    title: i.title,
    category: i.category,
    description: i.description ?? null,
    pay_amount_pesewas: i.payAmountPesewas,
    pay_unit: i.payUnit,
    area: i.area,
    landmark: i.landmark ?? null,
    gps_address: i.gpsAddress ?? null,
    starts_at: i.startsAt,
    duration_minutes: i.durationMinutes ?? null,
    slots: i.slots,
    requirements: i.requirements ?? null,
    requires_verified_worker: i.requiresVerifiedWorker,
    short_code: await allocateShortCode(tx),
  });
}
