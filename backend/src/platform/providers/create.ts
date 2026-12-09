import type { Config } from '../config.ts';
import { AfricasTalkingSms } from './africastalking.ts';
import { createFakeProviders } from './fakes.ts';
import { LocalEncryptedStore } from './local-store.ts';
import type { Providers } from './index.ts';

/**
 * Providers for a running server, chosen by configuration.
 *
 * Push stays a fake until FCM/APNs credentials exist (no Firebase project or
 * paid Apple account yet); tokens are still stored and the fake records what
 * would have been sent.
 */
export function createProviders(c: Config): Providers {
  if (c.NODE_ENV === 'production' && c.SMS_PROVIDER === 'fake') {
    throw new Error('Production sign-in requires a configured SMS provider. Use development mode for fake SMS.');
  }
  const fakes = {
    ...createFakeProviders(),
    files: new LocalEncryptedStore({ dir: c.STORAGE_DIR, secret: c.STORAGE_SECRET }),
  };
  if (c.SMS_PROVIDER === 'africastalking') {
    if (!c.AT_API_KEY) throw new Error('SMS_PROVIDER=africastalking needs AT_API_KEY');
    return {
      ...fakes,
      sms: new AfricasTalkingSms({ username: c.AT_USERNAME, apiKey: c.AT_API_KEY, senderId: c.AT_SENDER_ID }),
    };
  }
  return fakes;
}
