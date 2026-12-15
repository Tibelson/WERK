/**
 * The typed API client. Every request shape here comes from `openapi.yaml` via
 * `schema.d.ts` — nothing in this app hand-writes a fetch type (rules/web.md).
 *
 * Regenerate after any contract change:  npm run api:types
 */

import createClient, { type Middleware } from 'openapi-fetch';
import type { paths, components } from './schema';

export type Schemas = components['schemas'];
export type Job = Schemas['Job'];
export type JobCompact = Schemas['JobCompact'];
export type Applicant = Schemas['Applicant'];
export type Agreement = Schemas['Agreement'];
export type Report = Schemas['Report'];
export type Verification = Schemas['Verification'];
export type Me = Schemas['Me'];
export type ErrorCode = Schemas['ErrorCode'];
export type ApiError = Schemas['Error'];

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4010';

/**
 * Human-readable text for each error code. The contract says `error.message`
 * may change and must not be branched on, so the UI owns its own copy keyed by
 * the stable `error.code`.
 *
 * Written for someone who is not a developer and may be on a market floor.
 */
const ERROR_TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Some details need fixing.',
  UNAUTHORIZED: 'Please sign in again.',
  NOT_ALLOWED: 'You do not have permission to do that.',
  NOT_FOUND: 'That is no longer available.',
  OTP_INVALID: 'That code is not correct.',
  OTP_EXPIRED: 'That code has expired. Request a new one.',
  RATE_LIMITED: 'Too many tries. Please wait a moment.',
  JOB_FILLED: 'This job was filled before your application reached us.',
  SLOTS_FULL: 'All slots for this job are already filled.',
  ALREADY_APPLIED: 'You have already applied for this job.',
  ALREADY_RATED: 'You have already left a rating.',
  NOT_COMPLETED: 'Both sides need to confirm the work is done first.',
  REPORT_OPEN: 'This is on hold while a reported problem is reviewed.',
  IMAGE_TOO_LARGE: 'That photo is too large. Try again.',
  CONSENT_REQUIRED: 'Please agree before continuing.',
  PHONE_TAKEN: 'That phone number already has an account.',
  ACCOUNT_HAS_ACTIVE_WORK: 'Finish or report your accepted jobs before deleting your account.',
};

export function messageForError(code: string | undefined, fallback?: string): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  return fallback ?? 'Something went wrong. Please try again.';
}

/** Narrow an unknown error body to the contract's error shape. */
export function asApiError(body: unknown): ApiError['error'] | null {
  if (typeof body !== 'object' || body === null) return null;
  const e = (body as { error?: unknown }).error;
  if (typeof e !== 'object' || e === null) return null;
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (typeof code !== 'string' || typeof message !== 'string') return null;
  return e as ApiError['error'];
}

/**
 * Logs request id and timing, never the body — a request body here can carry a
 * phone number or an ID number, which must never be logged (rules: observability,
 * privacy-review).
 */
const telemetry: Middleware = {
  async onResponse({ request, response }) {
    if (process.env.NODE_ENV === 'production') return;
    const id = response.headers.get('x-request-id') ?? '-';
    console.debug(`[api] ${request.method} ${new URL(request.url).pathname} → ${response.status} (${id})`);
  },
};

export function createApiClient(
  opts: {
    baseUrl?: string;
    accessToken?: string;
    /** Replaces global fetch; `authedApi` uses it to refresh on a 401. */
    fetch?: (input: Request) => Promise<Response>;
  } = {},
) {
  const client = createClient<paths>({
    baseUrl: opts.baseUrl ?? API_BASE_URL,
    headers: opts.accessToken ? { Authorization: `Bearer ${opts.accessToken}` } : undefined,
    fetch: opts.fetch,
  });
  client.use(telemetry);
  return client;
}

/** Shared client for server components. */
export const api = createApiClient();
