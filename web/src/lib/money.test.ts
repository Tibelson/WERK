import { describe, it, expect } from 'vitest';
import { formatMoney, formatPay, describePay, parseCedisToPesewas } from './money';

describe('formatMoney', () => {
  it('renders whole cedis with two decimals', () => {
    expect(formatMoney(8000)).toBe('GHS 80.00');
  });

  it('renders pesewas', () => {
    expect(formatMoney(8050)).toBe('GHS 80.50');
    expect(formatMoney(8005)).toBe('GHS 80.05');
  });

  it('renders zero', () => {
    expect(formatMoney(0)).toBe('GHS 0.00');
  });

  it('groups thousands', () => {
    expect(formatMoney(120075)).toBe('GHS 1,200.75');
  });

  it('rejects a float, rather than silently rounding it', () => {
    // A float here means money leaked through as cedis somewhere upstream.
    expect(() => formatMoney(80.5)).toThrow(TypeError);
  });
});

describe('formatPay', () => {
  it('appends the unit', () => {
    expect(formatPay(8000, 'shift')).toBe('GHS 80.00/shift');
    expect(formatPay(1500, 'hour')).toBe('GHS 15.00/hr');
    expect(formatPay(5000, 'task')).toBe('GHS 50.00/task');
  });
});

describe('describePay (screen reader text)', () => {
  it('speaks whole cedis', () => {
    expect(describePay(8000, 'shift')).toBe('80 Ghana cedis per shift');
  });

  it('speaks pesewas too', () => {
    expect(describePay(8050, 'hour')).toBe('80 Ghana cedis and 50 pesewas per hour');
  });

  it('uses the singular', () => {
    expect(describePay(100, 'task')).toBe('1 Ghana cedi per task');
    expect(describePay(101, 'task')).toBe('1 Ghana cedi and 1 pesewa per task');
  });

  it('never reads out punctuation', () => {
    expect(describePay(120075, 'shift')).not.toMatch(/[,./]/);
  });
});

describe('parseCedisToPesewas', () => {
  it('parses what a poster actually types', () => {
    expect(parseCedisToPesewas('80')).toBe(8000);
    expect(parseCedisToPesewas('80.50')).toBe(8050);
    expect(parseCedisToPesewas('80.5')).toBe(8050);
    expect(parseCedisToPesewas(' GHS 80 ')).toBe(8000);
    expect(parseCedisToPesewas('1,200.75')).toBe(120075);
  });

  it('returns null on anything ambiguous instead of guessing', () => {
    expect(parseCedisToPesewas('')).toBeNull();
    expect(parseCedisToPesewas('eighty')).toBeNull();
    expect(parseCedisToPesewas('80.567')).toBeNull();
    expect(parseCedisToPesewas('-80')).toBeNull();
    expect(parseCedisToPesewas('80 cedis')).toBeNull();
  });

  it('round-trips with formatMoney', () => {
    for (const raw of ['80', '80.05', '1,200.75', '0.01']) {
      const pesewas = parseCedisToPesewas(raw);
      expect(pesewas).not.toBeNull();
      expect(parseCedisToPesewas(formatMoney(pesewas!))).toBe(pesewas);
    }
  });
});
