/**
 * Idempotency keys. Every write reachable from offline sync or a retry carries
 * one (AGENTS.md rule 4); the server stores the result against the key, so
 * replaying it returns the original outcome instead of creating a second row.
 *
 * The key must be generated **once per user intent** and reused across
 * retries. Generating a fresh key inside a retry loop defeats the entire
 * mechanism — that is the bug this module exists to prevent.
 */

/** A fresh key for one user action. Call this when the user acts, not when you send. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/**
 * Remembers the key for a given intent so a retry reuses it.
 *
 * `intentId` identifies the user's action — e.g. `accept:<application_id>`.
 * Pressing "Accept" twice on the same applicant reuses one key, so the second
 * press cannot create a second agreement.
 */
export class IdempotencyKeyStore {
  private readonly keys = new Map<string, string>();

  keyFor(intentId: string): string {
    const existing = this.keys.get(intentId);
    if (existing) return existing;
    const key = newIdempotencyKey();
    this.keys.set(intentId, key);
    return key;
  }

  /** Call only after the server has confirmed the write. */
  clear(intentId: string): void {
    this.keys.delete(intentId);
  }

  get size(): number {
    return this.keys.size;
  }
}
