import express, { Router } from 'express';
import { withTransaction } from '../../platform/db/pool.ts';
import { runOnce } from '../../platform/idempotency.ts';
import { NotFound, NotAllowed, ConsentRequired, ImageTooLarge } from '../../platform/errors.ts';
import type { Providers } from '../../platform/providers/index.ts';
import { logger } from '../../platform/log.ts';
import * as identity from '../../modules/identity/index.ts';
import * as jobs from '../../modules/jobs/index.ts';
import * as tasks from '../../modules/tasks/index.ts';
import * as payments from '../../modules/payments/index.ts';
import * as notifications from '../../modules/notifications/index.ts';
import { authenticate, requireRole, handle, idempotencyKey, param } from './middleware.ts';
import * as s from './serializers.ts';
import { PAGE_SIZE, decodePageCursor, toPage } from './paging.ts';
import type { Request, Response } from 'express';
import { MAX_IMAGE_BYTES, parseMultipart, readIdImage, signFileLink, verifyFileLink } from './files.ts';
import { afterAccepted, afterRejected, afterPayment, afterReportResolved, afterOtpRequested } from '../after-commit.ts';

/**
 * HTTP routes.
 *
 * Adapters only: every route parses the request, calls **the same use case**
 * that USSD and sync call, and serialises the result (AGENTS.md rule 3). No
 * business rule and no SQL lives in this file.
 */
/**
 * A stored rejection from `runOnce`, as the contract's 409. A reused key gets
 * its own message; every business refusal keeps the route's own wording.
 */
function sendRejection(req: Request, res: Response, reason: string, fallbackMessage: string): void {
  const message =
    reason === 'IDEMPOTENCY_KEY_REUSED'
      ? 'That Idempotency-Key was already used for another request. Send a new one.'
      : fallbackMessage;
  res.status(409).json({ error: { code: reason, message, request_id: req.requestId } });
}

export function createRoutes(providers: Providers): Router {
  const r = Router();

  // ───────────────────────────── auth ─────────────────────────────
  r.post(
    '/auth/otp/request',
    handle(async (req, res) => {
      const result = await withTransaction((tx) => identity.requestOtp(tx, req.body));
      // Sent after the code is committed, through the configured SMS provider
      // (the fake one in development). A failed send is logged, not returned:
      // the response must look the same whether or not the number exists.
      await afterOtpRequested(providers, result.phone, result.code);
      // Outside production the code also comes back, so the demo works without
      // a real aggregator.
      res.status(202).json({ retry_after_seconds: result.retry_after_seconds, dev_code: result.devCode });
    }),
  );

  r.post(
    '/auth/otp/verify',
    handle(async (req, res) => {
      const outcome = await withTransaction((tx) =>
        identity.verifyOtp(tx, {
          phone: req.body?.phone,
          code: req.body?.code,
          role: req.body?.role,
          inviteCode: req.body?.invite_code,
        }),
      );
      // Raised only after the transaction committed the failed attempt.
      if (!outcome.ok) throw outcome.error;
      const { tokens, user } = outcome;
      const stats = await withTransaction((tx) => identity.getWorkerStats(tx, user.id));
      res.json({ ...tokens, user: s.me(user, stats) });
    }),
  );

  r.post(
    '/auth/token/refresh',
    handle(async (req, res) => {
      const { tokens, user } = await withTransaction((tx) =>
        identity.refreshTokens(tx, String(req.body?.refresh_token ?? '')),
      );
      const stats = await withTransaction((tx) => identity.getWorkerStats(tx, user.id));
      res.json({ ...tokens, user: s.me(user, stats) });
    }),
  );

  // ──────────────────────────── me ────────────────────────────
  r.get(
    '/me',
    authenticate,
    handle(async (req, res) => {
      const user = await withTransaction((tx) => identity.getUser(tx, req.user!.id));
      if (!user) throw new NotFound();
      const stats = await withTransaction((tx) => identity.getWorkerStats(tx, user.id));
      res.json(s.me(user, stats));
    }),
  );

  r.patch(
    '/me',
    authenticate,
    handle(async (req, res) => {
      const { user, stats } = await withTransaction(async (tx) => {
        const u = await identity.updateMe(tx, req.user!.id, req.body);
        return { user: u, stats: await identity.getWorkerStats(tx, u.id) };
      });
      res.json(s.me(user, stats));
    }),
  );

  r.delete(
    '/me',
    authenticate,
    handle(async (req, res) => {
      const userId = req.user!.id;
      // One transaction: either the account is fully released and erased, or
      // nothing changed. Each module acts on its own tables only.
      const { imageKeys } = await withTransaction(async (tx) => {
        await tasks.assertNoActiveWork(tx, userId);
        await jobs.releaseUserWork(tx, userId);
        await notifications.forgetUserDevices(tx, userId);
        return identity.eraseAccount(tx, { userId, requestId: req.requestId });
      });
      // Images go after commit: a failed delete leaves an orphaned encrypted
      // file (logged), never a database row pointing at a missing image.
      for (const key of imageKeys) {
        await providers.files.delete(key).catch((err: unknown) =>
          logger.warn({ event: 'account.image_delete_failed', requestId: req.requestId, err: String(err) }, 'image not deleted'),
        );
      }
      res.status(204).end();
    }),
  );

  r.put(
    '/me/devices',
    authenticate,
    handle(async (req, res) => {
      await withTransaction((tx) => notifications.registerDevice(tx, req.user!.id, req.body));
      res.status(204).end();
    }),
  );

  r.delete(
    '/me/devices',
    authenticate,
    handle(async (req, res) => {
      await withTransaction((tx) => notifications.unregisterDevice(tx, req.user!.id, req.body));
      res.status(204).end();
    }),
  );

  // ──────────────────────────── agent ────────────────────────────
  r.get(
    '/agent/workers',
    authenticate,
    requireRole('agent'),
    handle(async (req, res) => {
      const before = decodePageCursor(req.query.cursor);
      const rows = await withTransaction((tx) =>
        identity.listRegisteredWorkers(tx, req.user!.id, PAGE_SIZE + 1, before),
      );
      const page = toPage(rows, (w) => ({ t: w.page_t, id: w.id }));
      res.json({ items: page.items.map(s.registeredWorker), next_cursor: page.next_cursor });
    }),
  );

  r.get(
    '/me/applications',
    authenticate,
    handle(async (req, res) => {
      const after = decodePageCursor(req.query.cursor);
      const status = req.query.status ? String(req.query.status) : undefined;
      const body = await withTransaction(async (tx) => {
        const rows = await jobs.listApplicationsForWorker(tx, req.user!.id, PAGE_SIZE + 1, after, status);
        const page = toPage(rows, (a) => ({ t: a.page_t, id: a.id }));
        const items = await Promise.all(
          page.items.map(async (a) => {
            const ag = await jobs.getAgreementByApplication(tx, a.id);
            return s.application(a, ag?.id ?? null);
          }),
        );
        return { items, next_cursor: page.next_cursor };
      });
      res.json(body);
    }),
  );

  r.get(
    '/me/agreements',
    authenticate,
    handle(async (req, res) => {
      const after = decodePageCursor(req.query.cursor);
      const body = await withTransaction(async (tx) => {
        const rows = await tasks.listAgreementsByState(
          tx,
          req.user!.id,
          req.query.state,
          PAGE_SIZE + 1,
          after,
        );
        const page = toPage(rows, (a) => ({ t: a.page_t, id: a.id }));
        const items = await Promise.all(
          page.items.map(async (a) => {
            const c = await tasks.getCompletion(tx, a.id);
            const open = await tasks.hasOpenReport(tx, a.id);
            return s.agreement(a, { completion: s.completion(c, open) });
          }),
        );
        return { items, next_cursor: page.next_cursor };
      });
      res.json(body);
    }),
  );

  // ──────────────────────────── jobs ────────────────────────────
  r.get(
    '/jobs',
    authenticate,
    handle(async (req, res) => {
      const q = req.query;
      const after = decodePageCursor(q.cursor);
      const body = await withTransaction(async (tx) => {
        // A poster sees their own jobs; anyone else browses what is open.
        const user = await identity.getUser(tx, req.user!.id);
        const rows =
          user?.role === 'poster'
            ? await jobs.listJobsByPoster(tx, req.user!.id, PAGE_SIZE + 1, after)
            : await jobs.browseJobs(tx, {
                category: q.category ? String(q.category) : undefined,
                area: q.area ? String(q.area) : undefined,
                // Workers never see a job that has already started (contract: defaults to now).
                from: q.from ? new Date(String(q.from)) : new Date(),
                minPay: q.min_pay_pesewas ? Number(q.min_pay_pesewas) : undefined,
                limit: PAGE_SIZE + 1,
                after,
              });
        const page = toPage(rows, (j) => ({ t: j.page_t, id: j.id }));

        const items = await Promise.all(
          page.items.map(async (job) => {
            const accepted = await jobs.countAccepted(tx, job.id);
            return { ...s.jobCompact(job), slots_remaining: Math.max(0, job.slots - accepted) };
          }),
        );
        return { items, next_cursor: page.next_cursor };
      });
      res.json(body);
    }),
  );

  r.post(
    '/jobs',
    authenticate,
    requireRole('poster', 'admin'),
    handle(async (req, res) => {
      const b = req.body ?? {};
      const job = await withTransaction((tx) =>
        jobs.postJob(tx, {
          posterId: req.user!.id,
          title: b.title,
          category: b.category,
          description: b.description,
          payAmountPesewas: b.pay_amount_pesewas,
          payUnit: b.pay_unit,
          area: b.area,
          landmark: b.landmark,
          gpsAddress: b.gps_address,
          startsAt: b.starts_at,
          durationMinutes: b.duration_minutes,
          slots: b.slots,
          requirements: b.requirements,
          requiresVerifiedWorker: b.requires_verified_worker ?? false,
        }),
      );
      res.status(201).json(s.jobFull(job, { slotsRemaining: job.slots }));
    }),
  );

  r.get(
    '/jobs/:job_id',
    authenticate,
    handle(async (req, res) => {
      const payload = await withTransaction(async (tx) => {
        const job = await jobs.getJob(tx, param(req, 'job_id'));
        if (!job) throw new NotFound('That job no longer exists.');
        const accepted = await jobs.countAccepted(tx, job.id);
        const poster = await identity.getUser(tx, job.poster_id);
        return s.jobFull(job, {
          slotsRemaining: Math.max(0, job.slots - accepted),
          poster,
          posterVerified: poster?.verification_tier === 'id_verified',
        });
      });
      res.json(payload);
    }),
  );

  r.get(
    '/jobs/:job_id/applications',
    authenticate,
    handle(async (req, res) => {
      const after = decodePageCursor(req.query.cursor);
      const body = await withTransaction(async (tx) => {
        const job = await jobs.getJob(tx, param(req, 'job_id'));
        if (!job) throw new NotFound('That job no longer exists.');
        if (job.poster_id !== req.user!.id) throw new NotAllowed('This is not your job.');

        const rows = await jobs.listApplicationsForJob(
          tx,
          job.id,
          req.query.status ? String(req.query.status) : undefined,
          { limit: PAGE_SIZE + 1, after },
        );
        const page = toPage(rows, (a) => ({ t: a.page_t, id: a.id }));
        const items = await Promise.all(
          page.items.map(async (a) => {
            const user = await identity.getUser(tx, a.worker_id);
            const stats = await identity.getWorkerStats(tx, a.worker_id);
            return s.applicant(a, user!, stats);
          }),
        );
        return { items, next_cursor: page.next_cursor };
      });
      res.json(body);
    }),
  );

  r.post(
    '/jobs/:job_id/applications',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const outcome = await withTransaction(async (tx) => {
        const user = await identity.getUser(tx, req.user!.id);
        if (!user) throw new NotFound();
        return runOnce(tx, { key, userId: user.id, opType: 'APPLY' }, (t) =>
          jobs.applyToJob(t, {
            // The idempotency key doubles as the application id, so an offline
            // row keeps its identity (rules/sync-offline.md).
            applicationId: key,
            jobId: param(req, 'job_id'),
            workerId: user.id,
            channel: req.body?.channel ?? 'web',
            message: req.body?.message,
            workerTier: user.verification_tier,
          }),
        );
      });

      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'That application could not be accepted.');
        return;
      }
      // Through the serializer, never the raw row: the row carries
      // `message: null`, which the contract types as a string.
      res.status(201).json(s.application(outcome.result as jobs.Application));
    }),
  );

  // ───────────────────────── applications ─────────────────────────
  r.post(
    '/applications/:application_id/accept',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const outcome = await withTransaction((tx) =>
        runOnce(tx, { key, userId: req.user!.id, opType: 'ACCEPT' }, (t) =>
          jobs.acceptApplicant(t, {
            applicationId: param(req, 'application_id'),
            posterId: req.user!.id,
          }),
        ),
      );

      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'All slots for this job are already filled.');
        return;
      }

      // Notify AFTER the transaction commits. A failed SMS must never roll
      // back an acceptance the worker is relying on (ADR-001 §2.3).
      const agreement = outcome.result as jobs.Agreement;
      await afterAccepted(providers, agreement);

      res.status(201).json(s.agreement(agreement));
    }),
  );

  r.post(
    '/applications/:application_id/reject',
    authenticate,
    handle(async (req, res) => {
      const app = await withTransaction((tx) =>
        jobs.rejectApplicant(tx, {
          applicationId: param(req, 'application_id'),
          actorId: req.user!.id,
        }),
      );
      await afterRejected(providers, app);
      res.json(s.application(app));
    }),
  );

  r.post(
    '/applications/:application_id/withdraw',
    authenticate,
    handle(async (req, res) => {
      const app = await withTransaction((tx) =>
        jobs.withdrawApplication(tx, {
          applicationId: param(req, 'application_id'),
          actorId: req.user!.id,
        }),
      );
      res.json(s.application(app));
    }),
  );

  // ────────────────────────── agreements ──────────────────────────
  /** Load an agreement and check the caller is part of it. */
  async function loadAgreement(agreementId: string, userId: string) {
    return withTransaction(async (tx) => {
      const a = await jobs.getAgreement(tx, agreementId);
      if (!a) throw new NotFound('That agreement no longer exists.');
      if (a.worker_id !== userId && a.poster_id !== userId) {
        throw new NotAllowed('You are not part of this agreement.');
      }
      return a;
    });
  }

  r.get(
    '/agreements/:agreement_id',
    authenticate,
    handle(async (req, res) => {
      const a = await loadAgreement(param(req, 'agreement_id'), req.user!.id);
      const payload = await withTransaction(async (tx) => {
        const c = await tasks.getCompletion(tx, a.id);
        const open = await tasks.hasOpenReport(tx, a.id);
        // Each side gets the other's number, and only once accepted.
        const otherId = req.user!.id === a.worker_id ? a.poster_id : a.worker_id;
        const other = await identity.getUser(tx, otherId);
        return s.agreement(a, {
          completion: s.completion(c, open),
          contactPhone: other?.phone ?? null,
          canRate:
            !!(c?.worker_confirmed_at && c?.poster_confirmed_at) &&
            !(await notifications.hasRated(tx, a.id, req.user!.id)),
        });
      });
      res.json(payload);
    }),
  );

  r.post(
    '/agreements/:agreement_id/complete',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const a = await loadAgreement(param(req, 'agreement_id'), req.user!.id);
      const outcome = await withTransaction((tx) =>
        runOnce(tx, { key, userId: req.user!.id, opType: 'COMPLETE' }, (t) =>
          tasks.confirmDone(t, {
            agreementId: a.id,
            actorId: req.user!.id,
            workerId: a.worker_id,
            posterId: a.poster_id,
          }),
        ),
      );
      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'This is on hold while a reported problem is reviewed.');
        return;
      }
      const open = await withTransaction((tx) => tasks.hasOpenReport(tx, a.id));
      const c = await withTransaction((tx) => tasks.getCompletion(tx, a.id));
      res.json(s.completion(c, open));
    }),
  );

  r.post(
    '/agreements/:agreement_id/paid',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const a = await loadAgreement(param(req, 'agreement_id'), req.user!.id);
      const outcome = await withTransaction((tx) =>
        runOnce(tx, { key, userId: req.user!.id, opType: 'PAID' }, (t) =>
          payments.recordPayment(t, {
            agreementId: a.id,
            actorId: req.user!.id,
            declaration: req.body?.declaration,
            workerId: a.worker_id,
            posterId: a.poster_id,
          }),
        ),
      );
      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'That could not be recorded.');
        return;
      }
      await afterPayment(providers, a, String(req.body?.declaration));
      const open = await withTransaction((tx) => tasks.hasOpenReport(tx, a.id));
      const c = await withTransaction((tx) => tasks.getCompletion(tx, a.id));
      res.json(s.completion(c, open));
    }),
  );

  r.post(
    '/agreements/:agreement_id/reports',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const a = await loadAgreement(param(req, 'agreement_id'), req.user!.id);
      const outcome = await withTransaction((tx) =>
        runOnce(tx, { key, userId: req.user!.id, opType: 'REPORT' }, (t) =>
          tasks.openReport(t, {
            reportId: key,
            agreementId: a.id,
            reporterId: req.user!.id,
            type: req.body?.type,
            details: req.body?.details,
            workerId: a.worker_id,
            posterId: a.poster_id,
          }),
        ),
      );
      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'Could not open the report.');
        return;
      }
      res.status(201).json(s.report(outcome.result as tasks.Report));
    }),
  );

  r.post(
    '/agreements/:agreement_id/ratings',
    authenticate,
    handle(async (req, res) => {
      const key = idempotencyKey(req);
      const a = await loadAgreement(param(req, 'agreement_id'), req.user!.id);
      const rateeId = req.user!.id === a.worker_id ? a.poster_id : a.worker_id;
      const outcome = await withTransaction(async (tx) => {
        const c = await tasks.getCompletion(tx, a.id);
        if (!c?.worker_confirmed_at || !c?.poster_confirmed_at) {
          const { NotCompleted } = await import('../../platform/errors.ts');
          throw new NotCompleted();
        }
        return runOnce(tx, { key, userId: req.user!.id, opType: 'RATE' }, (t) =>
          notifications.rate(t, {
            agreementId: a.id,
            raterId: req.user!.id,
            rateeId,
            stars: Number(req.body?.stars),
            comment: req.body?.comment,
          }),
        );
      });
      if (outcome.status === 'rejected') {
        sendRejection(req, res, outcome.reason, 'Could not record the rating.');
        return;
      }
      res.status(201).json(s.rating(outcome.result as Parameters<typeof s.rating>[0]));
    }),
  );

  // ──────────────────────── verifications ────────────────────────
  // Multipart only on this route; 2 MB image plus a little for the other fields.
  const rawUpload = express.raw({ type: 'multipart/form-data', limit: MAX_IMAGE_BYTES + 64 * 1024 });

  r.post(
    '/verifications',
    authenticate,
    (req, res, next) =>
      rawUpload(req, res, (err?: unknown) =>
        next((err as { type?: string } | undefined)?.type === 'entity.too.large' ? new ImageTooLarge() : err),
      ),
    handle(async (req, res) => {
      const form = await parseMultipart(req);
      const consent = form.get('consent') === 'true';
      if (!consent) throw new ConsentRequired('Please agree to WERK checking your ID.');
      const image = await readIdImage(form);
      const imageKey = `verifications/${crypto.randomUUID()}`;

      const v = await withTransaction(async (tx) => {
        const row = await identity.submitVerification(tx, {
          userId: req.user!.id,
          idType: String(form.get('id_type') ?? '') as 'ghana_card', // validated by the use case
          idNumber: String(form.get('id_number') ?? ''),
          imageKey,
          consent,
        });
        // Stored inside the transaction: if the image cannot be written the
        // submission rolls back, so no row ever points at a missing image.
        await providers.files.put(imageKey, image, 'image/jpeg');
        return row;
      });
      res.status(202).json(s.verification(v));
    }),
  );

  // A signed link to one ID image. The link itself carries no bearer token so
  // it works in an <img>; it expires in minutes and is never cached.
  r.get(
    '/files/:token',
    handle(async (req, res) => {
      const objectKey = await verifyFileLink(param(req, 'token'));
      const obj = await providers.files.get(objectKey);
      if (!obj) throw new NotFound();
      res.set('Cache-Control', 'no-store, private');
      res.set('X-Content-Type-Options', 'nosniff');
      res.type(obj.contentType).send(obj.bytes);
    }),
  );

  // ──────────────────────────── admin ────────────────────────────
  r.get(
    '/admin/verifications',
    authenticate,
    requireRole('admin'),
    handle(async (req, res) => {
      const status = (String(req.query.status ?? 'pending') as 'pending' | 'approved' | 'rejected');
      const after = decodePageCursor(req.query.cursor);
      const rows = await withTransaction((tx) => identity.listVerifications(tx, status, PAGE_SIZE + 1, after));
      const page = toPage(rows, (v) => ({ t: v.page_t, id: v.id }));
      res.json({ items: page.items.map(s.verification), next_cursor: page.next_cursor });
    }),
  );

  r.get(
    '/admin/verifications/:verification_id/image',
    authenticate,
    requireRole('admin'),
    handle(async (req, res) => {
      const id = param(req, 'verification_id');
      const objectKey = await withTransaction(async (tx) => {
        const v = await identity.getVerification(tx, id);
        if (!v?.image_key) throw new NotFound('That submission has no image.');
        // Every view of an ID image is audited (privacy-review).
        await identity.writeAudit(tx, {
          actorId: req.user!.id,
          actorRole: 'admin',
          action: 'verification.image_viewed',
          targetType: 'verification',
          targetId: id,
          requestId: req.requestId,
        });
        return v.image_key;
      });
      const link = await signFileLink(objectKey);
      res.set('Cache-Control', 'no-store');
      res.json({
        url: `${req.protocol}://${req.get('host')}/v1/files/${link.token}`,
        expires_at: link.expiresAt.toISOString(),
      });
    }),
  );

  r.post(
    '/admin/verifications/:verification_id/decision',
    authenticate,
    requireRole('admin'),
    handle(async (req, res) => {
      const v = await withTransaction((tx) =>
        identity.decideVerification(tx, {
          verificationId: param(req, 'verification_id'),
          adminId: req.user!.id,
          decision: req.body?.decision,
          reason: req.body?.reason ?? null,
          requestId: req.requestId,
        }),
      );
      res.json(s.verification(v));
    }),
  );

  r.get(
    '/admin/reports',
    authenticate,
    requireRole('admin'),
    handle(async (req, res) => {
      const after = decodePageCursor(req.query.cursor);
      const rows = await withTransaction((tx) =>
        tasks.listReports(tx, {
          status: (req.query.status as 'open' | 'resolved') ?? 'open',
          type: req.query.type as tasks.Report['type'] | undefined,
          limit: PAGE_SIZE + 1,
          after,
        }),
      );
      const page = toPage(rows, (r) => ({ t: r.page_t, id: r.id }));
      res.json({ items: page.items.map(s.report), next_cursor: page.next_cursor });
    }),
  );

  r.post(
    '/admin/reports/:report_id/resolve',
    authenticate,
    requireRole('admin'),
    handle(async (req, res) => {
      const report = await withTransaction(async (tx) => {
        const resolved = await tasks.resolveReport(tx, {
          reportId: param(req, 'report_id'),
          resolution: String(req.body?.resolution ?? ''),
          adminId: req.user!.id,
        });
        await identity.writeAudit(tx, {
          actorId: req.user!.id,
          actorRole: 'admin',
          action: 'report.resolved',
          targetType: 'report',
          targetId: resolved.id,
          reason: resolved.resolution,
          requestId: req.requestId,
        });
        return resolved;
      });
      await afterReportResolved(providers, report);
      res.json(s.report(report));
    }),
  );

  return r;
}
