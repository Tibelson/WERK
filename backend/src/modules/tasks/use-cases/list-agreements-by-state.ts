import { z } from 'zod';
import type { Tx } from '../../../platform/db/pool.ts';
import type { PagePosition, Paged } from '../../../platform/db/keyset.ts';
import * as jobs from '../../jobs/index.ts';
import { completedAgreementIds } from '../repo.ts';

const stateInput = z.enum(['upcoming', 'completed', 'all']).default('all');

/**
 * Match the clients' My Work tabs: both confirmations mean completed, even
 * when payment is outstanding or a report is open. Everything else is upcoming.
 * Scan bounded batches through jobs' public API to preserve table ownership.
 * Fill the requested limit AFTER filtering, including the caller's lookahead
 * row, so a page of non-matches cannot hide later matching agreements.
 */
export async function listAgreementsByState(
  tx: Tx,
  userId: string,
  rawState: unknown,
  limit: number,
  after: PagePosition | null = null,
): Promise<Paged<jobs.Agreement>[]> {
  const state = stateInput.parse(rawState);
  if (state === 'all') return jobs.listAgreementsForUser(tx, userId, limit, after);

  const matches: Paged<jobs.Agreement>[] = [];
  const batchSize = 100;
  let position = after;
  while (matches.length < limit) {
    const batch = await jobs.listAgreementsForUser(tx, userId, batchSize, position);
    const completed = await completedAgreementIds(
      tx,
      batch.map((a) => a.id),
    );
    for (const agreement of batch) {
      if (completed.has(agreement.id) === (state === 'completed')) matches.push(agreement);
      if (matches.length === limit) return matches;
    }
    if (batch.length < batchSize) break;
    const last = batch.at(-1)!;
    position = { t: last.page_t, id: last.id };
  }
  return matches;
}
