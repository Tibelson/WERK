import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { config } from '../../platform/config.ts';
import { logger } from '../../platform/log.ts';
import { RateLimited } from '../../platform/errors.ts';

/**
 * Transport-level protection for the HTTP channel: security headers and
 * request-rate limits. No business rule here — the per-phone and daily
 * sign-in-code limits live in the identity module, where they apply to every
 * channel.
 */

/**
 * Headers for a JSON API that no browser should ever render or frame. The web
 * app is a separate Next.js server with its own headers.
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  // JSON and signed images only: nothing may run, load or frame.
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; frame-ancestors 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config().NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  // Authenticated answers are personal; never let a shared cache keep them.
  if (req.header('authorization') && !res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  next();
}

type Window = { count: number; resetAt: number };

/**
 * A fixed-window counter held in memory. ADR-008 runs one API instance, so
 * memory is the right store: no Redis to pay for or to fail. With more than
 * one instance each would count separately, so the limits would loosen by
 * the instance count — revisit (shared store) if the API is ever scaled out.
 */
export function rateLimit(opts: {
  name: string;
  limit: number;
  windowMs: number;
  key: (req: Request) => string | null;
}): RequestHandler {
  const windows = new Map<string, Window>();
  let lastSweep = Date.now();

  return (req, res, next) => {
    const key = opts.key(req);
    if (key === null) return next();

    const now = Date.now();
    // Drop finished windows now and then, so the map cannot grow without bound.
    if (now - lastSweep > opts.windowMs) {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      lastSweep = now;
    }

    let w = windows.get(key);
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + opts.windowMs };
      windows.set(key, w);
    }
    w.count += 1;

    if (w.count > opts.limit) {
      const retryAfter = Math.max(1, Math.ceil((w.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      // The key can be an IP or a user id; neither is a phone number, but log
      // only the limiter name and request id anyway.
      if (w.count === opts.limit + 1) {
        logger.warn({ event: 'rate_limit.hit', limiter: opts.name, requestId: req.requestId }, 'rate limited');
      }
      return next(new RateLimited());
    }
    next();
  };
}

/** The user id from a bearer token if present (unverified: only used as a bucket key), else the client IP. */
function userOrIp(req: Request): string {
  const auth = req.header('authorization') ?? '';
  if (auth.startsWith('Bearer ')) {
    const payload = auth.slice(7).split('.')[1];
    try {
      const sub = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString('utf8'))?.sub;
      // A forged sub only moves the caller into another bucket of the same size;
      // the token itself is still verified by `authenticate`.
      if (typeof sub === 'string' && sub.length <= 64) return `u:${sub}`;
    } catch {
      /* fall through to the IP */
    }
  }
  return `ip:${req.ip ?? 'unknown'}`;
}

/** The limiters, built per app so tests get fresh counters. */
export function createLimiters() {
  const c = config();
  return {
    /** Everything except the aggregator's USSD callback (key-protected, one IP for every caller). */
    general: rateLimit({
      name: 'general',
      limit: c.RATE_LIMIT_PER_MINUTE,
      windowMs: 60_000,
      key: (req) => (req.path.startsWith('/v1/ussd/') ? null : userOrIp(req)),
    }),
    /** Sign-in code requests per client IP: one machine cannot spray codes at many numbers. */
    otpPerIp: rateLimit({
      name: 'otp_per_ip',
      limit: c.OTP_REQUESTS_PER_IP_PER_HOUR,
      windowMs: 60 * 60_000,
      key: (req) => `ip:${req.ip ?? 'unknown'}`,
    }),
  };
}
