import { describe, it, expect } from 'vitest';
import { clientIpFrom, withClientIp } from './forwarded';

const h = (init: Record<string, string>) => new Headers(init);

describe('clientIpFrom', () => {
  it('takes the first x-forwarded-for entry', () => {
    expect(clientIpFrom(h({ 'x-forwarded-for': '41.66.10.2, 10.0.0.1, 127.0.0.1' }))).toBe(
      '41.66.10.2',
    );
  });

  it('falls back to x-real-ip', () => {
    expect(clientIpFrom(h({ 'x-real-ip': '41.66.10.2' }))).toBe('41.66.10.2');
    // A junk first entry does not win over a good x-real-ip.
    expect(clientIpFrom(h({ 'x-forwarded-for': 'unknown', 'x-real-ip': '41.66.10.2' }))).toBe(
      '41.66.10.2',
    );
  });

  it('accepts IPv6', () => {
    expect(clientIpFrom(h({ 'x-forwarded-for': '2c0f:2a80::1' }))).toBe('2c0f:2a80::1');
    expect(clientIpFrom(h({ 'x-forwarded-for': '::ffff:41.66.10.2' }))).toBe('::ffff:41.66.10.2');
  });

  it('returns null when there is nothing usable', () => {
    expect(clientIpFrom(h({}))).toBeNull();
    expect(clientIpFrom(h({ 'x-forwarded-for': 'evil.example' }))).toBeNull();
    expect(clientIpFrom({ get: () => '1.2.3.4 X-Admin: 1' })).toBeNull();
    expect(clientIpFrom(h({ 'x-forwarded-for': '41.66.10.2:5555' }))).toBeNull();
  });
});

describe('withClientIp', () => {
  it('sets only X-Forwarded-For, and only when known', () => {
    const out = withClientIp(new Headers({ authorization: 'Bearer t' }), '41.66.10.2');
    expect(out.get('x-forwarded-for')).toBe('41.66.10.2');
    expect([...out.keys()].sort()).toEqual(['authorization', 'x-forwarded-for']);
    expect(withClientIp(new Headers(), null).has('x-forwarded-for')).toBe(false);
  });
});
