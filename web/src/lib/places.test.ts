import { describe, it, expect } from 'vitest';
import { openPlaces } from './places';

const now = new Date('2026-12-12T08:00:00Z');
const job = (starts_at: string, slots_remaining?: number) => ({ starts_at, slots_remaining });

describe('openPlaces', () => {
  it('adds up the places on jobs still to come', () => {
    expect(
      openPlaces([job('2026-12-13T08:00:00Z', 3), job('2026-12-14T08:00:00Z', 1)], now),
    ).toEqual({ places: 4, jobs: 2 });
  });

  it('leaves out filled jobs, jobs that have started and unknown counts', () => {
    expect(
      openPlaces(
        [
          job('2026-12-13T08:00:00Z', 0),
          job('2026-12-11T08:00:00Z', 5),
          job('2026-12-12T08:00:00Z', 5),
          job('2026-12-13T08:00:00Z'),
        ],
        now,
      ),
    ).toEqual({ places: 0, jobs: 0 });
  });
});
