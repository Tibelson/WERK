import { Router } from 'express';
import { z } from 'zod';
import { withTransaction } from '../../platform/db/pool.ts';
import type { Providers } from '../../platform/providers/index.ts';
import { authenticate, handle } from '../http/middleware.ts';
import { syncOp, runSyncOp, type SyncResult } from './ops.ts';
import { pullChanges } from './changes.ts';

/**
 * The sync channel: batch push of offline ops, and the change pull.
 *
 * An adapter like the http routes — no business rule lives here; every op
 * reaches the same module use case its HTTP route uses.
 */

const pushBody = z.object({ ops: z.array(syncOp).min(1).max(50) });

export function createSyncRoutes(providers: Providers): Router {
  const r = Router();

  r.post(
    '/sync',
    authenticate,
    handle(async (req, res) => {
      const { ops } = pushBody.parse(req.body);
      // Sequential, in request order: a later op may depend on an earlier one
      // (apply, then report on the agreement it produced), and the results
      // must come back in request order anyway.
      const results: SyncResult[] = [];
      for (const op of ops) results.push(await runSyncOp(op, req.user!.id, providers));
      res.json({ results });
    }),
  );

  r.get(
    '/sync/changes',
    authenticate,
    handle(async (req, res) => {
      const limit = z.coerce.number().int().min(1).max(200).default(100).parse(req.query.limit ?? undefined);
      const since = typeof req.query.since === 'string' && req.query.since ? req.query.since : undefined;
      const payload = await withTransaction((tx) => pullChanges(tx, req.user!.id, since, limit));
      res.json(payload);
    }),
  );

  return r;
}
