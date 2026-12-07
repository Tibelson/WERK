import { z } from 'zod';

/**
 * Configuration, validated once at boot. A missing or malformed value fails
 * loudly here rather than as a confusing error on the first request.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 30),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  // 'silent' is a real pino level and is what tests use.
  LOG_LEVEL: z.enum(['silent', 'fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  SMS_PROVIDER: z.enum(['fake', 'africastalking']).default('fake'),
  // Africa's Talking. Username 'sandbox' targets their simulator.
  AT_USERNAME: z.string().default('sandbox'),
  AT_API_KEY: z.string().optional(),
  AT_SENDER_ID: z.string().optional(),
  // Shared secret the aggregator puts on the callback URL (?key=).
  USSD_CALLBACK_KEY: z.string().min(8).default('dev-ussd-key'),
  // Agents register other people, so the role is invite-only. Unset in
  // production means nobody can sign up as an agent; outside production a
  // demo code applies (see identity.agentInviteCode).
  AGENT_INVITE_CODE: z.string().min(6).optional(),
  // Encrypted local object storage for ID images (dev/demo).
  STORAGE_DIR: z.string().default('.data/objects'),
  STORAGE_SECRET: z.string().min(16).default('dev-storage-secret-change-me'),
  // How long an admin's signed link to an ID image lives.
  FILE_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  // What SMS bodies tell people to dial.
  USSD_CODE: z.string().default('*384*123#'),
  PUSH_PROVIDER: z.enum(['fake']).default('fake'),
  IDENTITY_VERIFIER: z.enum(['mock']).default('mock'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid configuration:\n${issues}`);
  }
  return parsed.data;
}

let cached: Config | null = null;

export function config(): Config {
  cached ??= loadConfig();
  return cached;
}

/** Test helper: forget the cached config so a test can change the environment. */
export function resetConfig(): void {
  cached = null;
}
