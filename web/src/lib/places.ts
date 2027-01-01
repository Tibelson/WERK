import type { Job, JobCompact } from './api/client';

/**
 * What the poster can still fill: places on jobs that haven't started yet. The
 * list also holds past jobs, which keep their unfilled places forever.
 */
export function openPlaces(
  jobs: Pick<JobCompact | Job, 'starts_at' | 'slots_remaining'>[],
  now: Date = new Date(),
): { places: number; jobs: number } {
  const open = jobs.filter(
    (job) => (job.slots_remaining ?? 0) > 0 && Date.parse(job.starts_at) > now.getTime(),
  );
  return {
    places: open.reduce((sum, job) => sum + (job.slots_remaining ?? 0), 0),
    jobs: open.length,
  };
}
