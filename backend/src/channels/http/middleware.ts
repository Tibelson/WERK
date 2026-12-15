import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { isDomainError, ValidationFailed } from '../../platform/errors.ts';
import { logger } from '../../platform/log.ts';
import { withTransaction } from '../../platform/db/pool.ts';
import * as identity from '../../modules/identity/index.ts';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      user?: { id: string; role: identity.Role };
    }
  }
}

/**
 * Attach a request id to every request and every log line for it.
 *
 * ADR-001 accepts a single process, so logs are the main way to understand a
 * failure. Without a correlating id you cannot answer "what happened to this
 * user's application?" (observability skill).
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  req.requestId = (req.header('x-request-id') ?? randomUUID()).slice(0, 64);
  res.setHeader('x-request-id', req.requestId);
  next();
}

export function accessLog(req: Request, res: Response, next: NextFunction): void {
  const started = Date.now();
  res.on('finish', () => {
    logger.info(
      {
        event: 'http.request',
        requestId: req.requestId,
        method: req.method,
        // The path template, not the URL: a URL can carry an id we would
        // rather not log, and the template is what you aggregate on anyway.
        path: req.route?.path ?? req.path,
        status: res.statusCode,
        durationMs: Date.now() - started,
        userId: req.user?.id,
      },
      'request',
    );
  });
  next();
}

/** Require a valid access token. Sets `req.user`. */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw new (await import('../../platform/errors.ts')).Unauthorized();
    const claims = await identity.verifyToken(token, 'access');
    // A deleted account's tokens stop working at once, not when they expire.
    if (!(await withTransaction((tx) => identity.isActiveUser(tx, claims.sub)))) {
      throw new (await import('../../platform/errors.ts')).Unauthorized('This account no longer exists.');
    }
    req.user = { id: claims.sub, role: claims.role };
    next();
  } catch (err) {
    next(err);
  }
}

/** Require one of the given roles. Runs after `authenticate`. */
export function requireRole(...roles: identity.Role[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const { NotAllowed, Unauthorized } = await import('../../platform/errors.ts');
    if (!req.user) return next(new Unauthorized());
    // Read the role from the database rather than trusting the token: a role
    // change must take effect without waiting for the token to expire.
    const user = await withTransaction((tx) => identity.getUser(tx, req.user!.id));
    if (!user || !roles.includes(user.role)) return next(new NotAllowed());
    req.user.role = user.role;
    next();
  };
}

/** The Idempotency-Key header, validated. Required on sync-reachable writes. */
export function idempotencyKey(req: Request): string {
  const key = req.header('idempotency-key');
  if (!key || !/^[0-9a-f-]{36}$/i.test(key)) {
    throw new Error('IDEMPOTENCY_KEY_REQUIRED');
  }
  return key;
}

/**
 * The single error boundary.
 *
 * Domain errors are expected outcomes: logged at warn, mapped to the contract's
 * 4xx codes. Anything else is a genuine fault: logged at error with the request
 * id, and the client gets a generic message — never a stack trace or SQL
 * (observability skill).
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof Error && err.message === 'IDEMPOTENCY_KEY_REQUIRED') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'This request needs an Idempotency-Key header.',
        field: 'Idempotency-Key',
        request_id: req.requestId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({
      error: {
        code: 'VALIDATION_FAILED',
        message: first?.message ?? 'Some details need fixing.',
        field: first?.path.join('.'),
        request_id: req.requestId,
      },
    });
    return;
  }

  if (isDomainError(err)) {
    logger.warn(
      { event: 'domain.error', requestId: req.requestId, code: err.code, userId: req.user?.id },
      err.message,
    );
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.field ? { field: err.field } : {}),
        request_id: req.requestId,
      },
    });
    return;
  }

  logger.error(
    { event: 'unhandled.error', requestId: req.requestId, err },
    'unhandled error',
  );
  res.status(500).json({
    error: {
      code: 'VALIDATION_FAILED',
      message: 'Something went wrong. Please try again.',
      request_id: req.requestId,
    },
  });
}

/** Wrap an async handler so a rejected promise reaches the error handler. */
export function handle(
  fn: (req: Request, res: Response) => Promise<void>,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    fn(req, res).catch(next);
  };
}

/**
 * Read a route parameter as a string.
 *
 * Express 5 types params as `string | string[]`, because a pattern can repeat.
 * None of ours do, so this narrows once here instead of casting at every call
 * site — and throws rather than silently stringifying an array.
 */
export function param(req: Request, name: string): string {
  const value = (req.params as Record<string, string | string[] | undefined>)[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new ValidationFailed(`Missing ${name} in the URL.`, name);
  }
  return value;
}
