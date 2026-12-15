/**
 * External provider interfaces.
 *
 * Every external integration sits behind one of these (ADR-001 §10), so a
 * provider outage is contained: the adapter fails, the business write does not.
 * Tests use the fakes and never a real SMS, push or ID call
 * (rules/testing.md).
 */

export type SmsMessage = { to: string; body: string };
export type PushTarget = { platform: 'android' | 'ios'; token: string };
export type PushMessage = { userId: string; targets: PushTarget[]; title: string; body: string };

export interface SmsProvider {
  send(msg: SmsMessage): Promise<{ id: string }>;
}

export interface PushProvider {
  send(msg: PushMessage): Promise<{ id: string }>;
}

/**
 * Identity verification. Real NIA integration is out of scope
 * (AGENTS.md rule 7) — this interface is the seam a real provider would slot
 * into without the identity module changing.
 */
export interface IdentityVerifier {
  check(args: { idType: string; idNumberHash: string }): Promise<{ verified: boolean }>;
}

export type StoredObject = { bytes: Buffer; contentType: string };

/** Private object storage (ID images). Never public; served only through a signed, expiring link. */
export interface ObjectStore {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  /** Remove an object; a missing one is not an error. */
  delete(key: string): Promise<void>;
}

export type Providers = {
  sms: SmsProvider;
  push: PushProvider;
  identity: IdentityVerifier;
  files: ObjectStore;
};
