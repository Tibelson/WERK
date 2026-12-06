import pino from 'pino';

/**
 * Structured logging. Never a bare string in backend code (observability skill).
 *
 * `redact` is a backstop, not the primary defence: callers must mask before
 * logging. It catches the paths that are easy to miss — a provider error object
 * carrying the phone number it was called with, for instance.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'phone',
      '*.phone',
      '*.*.phone',
      'code',
      '*.code',
      'id_number',
      '*.id_number',
      'password',
      'token',
      '*.token',
      'access_token',
      'refresh_token',
      'authorization',
      'req.headers.authorization',
    ],
    censor: '[redacted]',
  },
  ...(process.env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
    : {}),
});

/**
 * `+233241234567` → `+23324****567`. Use this anywhere a phone number would
 * otherwise reach a log line (AGENTS.md rule 8).
 */
export function maskPhone(phone: string): string {
  if (phone.length < 10) return '****';
  return `${phone.slice(0, 6)}****${phone.slice(-3)}`;
}
