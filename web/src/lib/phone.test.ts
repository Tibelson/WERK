import { describe, it, expect } from 'vitest';
import { normalizePhone, maskPhone } from './phone';

describe('normalizePhone', () => {
  it('accepts the ways people actually write Ghana numbers', () => {
    for (const input of [
      '0241234567',
      '024 123 4567',
      '024-123-4567',
      '+233241234567',
      '+233 24 123 4567',
      '233241234567',
    ]) {
      expect(normalizePhone(input)).toBe('+233241234567');
    }
  });

  it('rejects anything it cannot be sure about', () => {
    for (const input of ['', '12345', '0241234', '024123456789', 'not a number', '+44241234567']) {
      expect(normalizePhone(input)).toBeNull();
    }
  });
});

describe('maskPhone', () => {
  it('matches the documented convention', () => {
    expect(maskPhone('+233241234567')).toBe('+23324****567');
  });

  it('masks regardless of input format', () => {
    expect(maskPhone('0241234567')).toBe('+23324****567');
    expect(maskPhone('024 123 4567')).toBe('+23324****567');
  });

  it('hides the middle digits', () => {
    const masked = maskPhone('+233241234567');
    // The four digits before the last three must not survive.
    expect(masked).not.toContain('1234');
    expect(masked.match(/\d/g)!.length).toBeLessThan('233241234567'.length);
  });

  it('never returns something longer than the number it hid', () => {
    expect(maskPhone('garbage')).toBe('****');
  });
});
