import express, { type Express } from 'express';
import type { Providers } from './platform/providers/index.ts';
import { createFakeProviders } from './platform/providers/fakes.ts';
import { requestId, accessLog, errorHandler } from './channels/http/middleware.ts';
import { createRoutes } from './channels/http/routes.ts';
import { createSyncRoutes } from './channels/sync/routes.ts';
import { createUssdRoutes } from './channels/ussd/routes.ts';
import { securityHeaders, createLimiters } from './channels/http/protection.ts';
import { config } from './platform/config.ts';

/**
 * Builds the application without starting a listener, so tests can drive it
 * with supertest and inject fake providers.
 */
export function createApp(providers: Providers = createFakeProviders()): Express {
  const app = express();

  app.disable('x-powered-by');
  // Which proxy hops may report the client IP (rate limits key on it).
  app.set('trust proxy', trustProxy(config().TRUST_PROXY));
  const limiters = createLimiters();
  app.use(express.json({ limit: '1mb' }));
  app.use(requestId);
  app.use(accessLog);
  app.use(securityHeaders);
  app.use(limiters.general);
  app.use('/v1/auth/otp/request', limiters.otpPerIp);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Everything is versioned under /v1, matching openapi.yaml exactly so the
  // mock and the real backend expose identical URLs.
  app.use('/v1', createRoutes(providers));
  app.use('/v1', createSyncRoutes(providers));
  app.use('/v1', createUssdRoutes(providers));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No such endpoint.' } });
  });

  app.use(errorHandler);

  return app;
}

/** `TRUST_PROXY` as Express wants it: a hop count, true/false, or a list of names/subnets. */
function trustProxy(value: string): boolean | number | string {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}
