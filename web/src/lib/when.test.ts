import { describe, it, expect } from 'vitest';
import { formatDay, formatStamp, formatTime, formatWhen, formatWhenLong } from './when';

const ISO = '2026-12-12T08:05:00Z';

describe('dates are shown in Ghana time, the same on the server and the client', () => {
  it('formats each length', () => {
    expect(formatWhen(ISO)).toBe('Sat 12 Dec, 08:05');
    expect(formatWhenLong(ISO)).toBe('Saturday 12 December at 08:05');
    expect(formatStamp(ISO)).toBe('12 Dec, 08:05');
    expect(formatDay(ISO)).toBe('12 Dec');
    expect(formatTime(ISO)).toBe('08:05');
  });

  it('converts an offset to Ghana time, across midnight', () => {
    expect(formatWhen('2026-12-12T00:30:00+01:00')).toBe('Fri 11 Dec, 23:30');
    expect(formatTime('2026-12-12T00:00:00Z')).toBe('00:00');
  });
});
