import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { createProviders } from '../providers/create.ts';

const development = {
  DATABASE_URL: 'postgresql://localhost/werk',
  JWT_SECRET: 'dev-only-change-me',
};
const production = {
  ...development,
  NODE_ENV: 'production',
  JWT_SECRET: 'test-only-independent-jwt-secret-32-chars',
  STORAGE_SECRET: 'test-only-independent-storage-secret-32-chars',
  USSD_CALLBACK_KEY: 'test-only-callback-key-24-chars',
};

describe('production startup configuration', () => {
  it('keeps development defaults usable and scheduled delivery opt-in', () => {
    expect(loadConfig(development).SCHEDULER_ENABLED).toBe(false);
    expect(loadConfig({ ...development, SCHEDULER_ENABLED: 'false' }).SCHEDULER_ENABLED).toBe(
      false,
    );
    expect(loadConfig({ ...development, SCHEDULER_ENABLED: 'true' }).SCHEDULER_ENABLED).toBe(true);
  });
  it('rejects short/default/reused production secrets', () => {
    expect(() => loadConfig({ ...development, NODE_ENV: 'production' })).toThrow(
      'Invalid production configuration',
    );
    expect(() => loadConfig({ ...production, JWT_SECRET: production.STORAGE_SECRET })).toThrow(
      'must differ',
    );
    expect(() => loadConfig(production)).not.toThrow();
  });
  it('refuses production fake SMS and missing real-provider credentials', () => {
    expect(() => createProviders(loadConfig(production))).toThrow('configured SMS provider');
    expect(() =>
      createProviders(loadConfig({ ...production, SMS_PROVIDER: 'africastalking' })),
    ).toThrow('AT_API_KEY');
  });
});
