/**
 * Test environment.
 *
 * Integration tests run against a **real PostgreSQL**, not a mock. The slot
 * check and the idempotency guarantee both depend on row locks and unique
 * constraints — a mocked database cannot prove either (write-tests skill).
 */

process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgresql://werk:werk@localhost:5432/werk_test';
process.env.JWT_SECRET ??= 'test-secret-at-least-16-chars';
process.env.LOG_LEVEL ??= 'silent';
