import { z } from 'zod';

/**
 * Configuration, validated once at boot. A missing or malformed value fails
 * loudly here rather than as a confusing error on the first request.
 */
const schema = z.object({
  // Secure by default: unset means production. Development and the demo must
  // say so explicitly (the npm scripts do), so a deploy that forgets this
  // variable never hands out sign-in codes in API responses.
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 30),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  // Sign-in codes sent across all numbers per 24 h. Each is an SMS we pay for,
  // so this caps toll fraud (someone pumping codes to premium numbers).
  OTP_DAILY_LIMIT: z.coerce.number().int().positive().default(2000),
  OTP_REQUESTS_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(20),
  // Requests per minute per signed-in user, or per IP when signed out.
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
  // Express 'trust proxy': which hops may tell us the client IP. 'loopback'
  // trusts the web app running on the same host; on Render use the private
  // network ('uniquelocal') so the web server's X-Forwarded-For is honoured.
  TRUST_PROXY: z.string().default('loopback'),
  // 'silent' is a real pino level and is what tests use.
  LOG_LEVEL: z.enum(['silent', 'fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  SMS_PROVIDER: z.enum(['fake', 'africastalking']).default('fake'),
  SCHEDULER_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(1000).max(3600000).default(60_000),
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
  const c = parsed.data;
  if (c.NODE_ENV === 'production') {
    const unsafe = productionProblems(c);
    if (unsafe.length) {
      throw new Error(
        `Refusing to start in production:\n${unsafe.map((u) => `  ${u}`).join('\n')}\n` +
          `(For local development set NODE_ENV=development; the npm scripts do.)`,
      );
    }
  }
  return c;
}

/** Settings that are fine on a laptop and dangerous on a server. */
export function productionProblems(c: Config): string[] {
  const problems: string[] = [];
  if (c.USSD_CALLBACK_KEY === 'dev-ussd-key') problems.push('USSD_CALLBACK_KEY is the development default');
  if (c.STORAGE_SECRET === 'dev-storage-secret-change-me') problems.push('STORAGE_SECRET is the development default');
  if (c.JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters in production');
  if (c.SMS_PROVIDER === 'fake') problems.push('SMS_PROVIDER is fake, so sign-in codes would never reach anyone');
  if (c.SMS_PROVIDER === 'africastalking' && !c.AT_API_KEY) problems.push('AT_API_KEY is missing');
  return problems;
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
