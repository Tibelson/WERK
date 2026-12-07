import { timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import { config } from '../../platform/config.ts';
import { logger, maskPhone } from '../../platform/log.ts';
import type { Providers } from '../../platform/providers/index.ts';
import { handleUssd } from './router.ts';
import { end } from './screens/format.ts';

/**
 * `POST /v1/ussd/callback`: the Africa's Talking USSD callback.
 *
 * Called by the aggregator, not by WERK clients, so there is no bearer token:
 * the URL carries a shared secret (`?key=`) configured in the aggregator's
 * dashboard. Replies are always 200 text/plain (`CON …` / `END …`), because an
 * error status shows the user a carrier error instead of a sentence.
 */
function keyMatches(given: unknown): boolean {
  const want = Buffer.from(config().USSD_CALLBACK_KEY);
  const got = Buffer.from(typeof given === 'string' ? given : '');
  return got.length === want.length && timingSafeEqual(got, want);
}

export function createUssdRoutes(providers: Providers): Router {
  const r = Router();

  r.post('/ussd/callback', express.urlencoded({ extended: false, limit: '8kb' }), async (req, res) => {
    res.type('text/plain');
    if (!keyMatches(req.query.key)) {
      logger.warn({ event: 'ussd.bad_key', requestId: req.requestId }, 'ussd callback with a wrong key');
      res.status(200).send(end('Service unavailable.'));
      return;
    }

    const { sessionId, phoneNumber, text } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof sessionId !== 'string' || typeof phoneNumber !== 'string') {
      res.status(400).send(end('Service unavailable.'));
      return;
    }

    try {
      const reply = await handleUssd(
        { sessionId, phoneNumber, text: typeof text === 'string' ? text : '' },
        providers,
      );
      logger.info(
        { event: 'ussd.screen', requestId: req.requestId, phone: maskPhone(phoneNumber), depth: String(text ?? '').split('*').filter(Boolean).length, ended: reply.startsWith('END') },
        'ussd screen',
      );
      res.status(200).send(reply);
    } catch (err) {
      logger.error({ event: 'ussd.failed', requestId: req.requestId, err: String(err) }, 'ussd handler failed');
      res.status(200).send(end('WERK is busy. Please try again in a few minutes.'));
    }
  });

  return r;
}
