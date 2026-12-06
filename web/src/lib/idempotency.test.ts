import { describe, it, expect } from 'vitest';
import { newIdempotencyKey, IdempotencyKeyStore } from './idempotency';

describe('newIdempotencyKey', () => {
  it('returns a distinct uuid each call', () => {
    const keys = new Set(Array.from({ length: 100 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(100);
    for (const k of keys) {
      expect(k).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    }
  });
});

describe('IdempotencyKeyStore', () => {
  it('reuses one key for the same intent, so a double-click cannot double-write', () => {
    const store = new IdempotencyKeyStore();
    const first = store.keyFor('accept:app-1');
    const second = store.keyFor('accept:app-1');
    expect(second).toBe(first);
  });

  it('gives different intents different keys', () => {
    const store = new IdempotencyKeyStore();
    expect(store.keyFor('accept:app-1')).not.toBe(store.keyFor('accept:app-2'));
  });

  it('issues a fresh key after the write is confirmed and cleared', () => {
    const store = new IdempotencyKeyStore();
    const first = store.keyFor('accept:app-1');
    store.clear('accept:app-1');
    expect(store.keyFor('accept:app-1')).not.toBe(first);
  });

  it('does not leak keys for cleared intents', () => {
    const store = new IdempotencyKeyStore();
    store.keyFor('a');
    store.keyFor('b');
    store.clear('a');
    expect(store.size).toBe(1);
  });
});
