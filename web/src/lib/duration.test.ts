import { describe, it, expect } from 'vitest';
import { formatDuration } from './duration';

describe('formatDuration', () => {
  it.each([
    [30, '30 minutes'],
    [60, '1 hour'],
    [480, '8 hours'],
    [90, '1 hour 30 minutes'],
    [121, '2 hours 1 minute'],
  ])('%i minutes reads as %s', (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});
