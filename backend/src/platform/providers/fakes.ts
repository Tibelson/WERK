import { logger, maskPhone } from '../log.ts';
import type { Providers, SmsMessage, PushMessage } from './index.ts';
import { MemoryStore } from './local-store.ts';

/**
 * Fakes for development, tests and the demo.
 *
 * They record what would have been sent so a test can assert on it, and they
 * can be told to fail — a provider outage must leave the business write intact,
 * and that is only testable if the fake can break on demand.
 */

export class FakeSmsProvider {
  readonly sent: SmsMessage[] = [];
  failNext = false;

  async send(msg: SmsMessage): Promise<{ id: string }> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('sms provider unavailable');
    }
    this.sent.push(msg);
    // Masked: an SMS body can contain a job code, but the recipient number is
    // personal data and must not reach a log (AGENTS.md rule 8).
    logger.debug({ event: 'sms.sent', to: maskPhone(msg.to) }, 'fake sms');
    return { id: `fake-sms-${this.sent.length}` };
  }
}

export class FakePushProvider {
  readonly sent: PushMessage[] = [];
  failNext = false;

  async send(msg: PushMessage): Promise<{ id: string }> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('push provider unavailable');
    }
    this.sent.push(msg);
    return { id: `fake-push-${this.sent.length}` };
  }
}

/** Mock NIA. Approves everything — a real check needs partnership access. */
export class MockIdentityVerifier {
  async check(): Promise<{ verified: boolean }> {
    return { verified: true };
  }
}

export function createFakeProviders(): Providers & {
  sms: FakeSmsProvider;
  push: FakePushProvider;
  files: MemoryStore;
} {
  return {
    sms: new FakeSmsProvider(),
    push: new FakePushProvider(),
    identity: new MockIdentityVerifier(),
    files: new MemoryStore(),
  };
}
