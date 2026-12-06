import Link from 'next/link';
import type { JobCompact, Job } from '@/lib/api/client';
import { Pay } from '@/components/Pay';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/States';

type Row = JobCompact | Job;

function formatWhen(iso: string): string {
  // Fixed locale + explicit timezone so server and client render the same
  // string. Letting the server guess a locale causes a hydration mismatch.
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Accra',
  }).format(new Date(iso));
}

function slotsTone(remaining: number): 'ok' | 'warn' | 'neutral' {
  if (remaining === 0) return 'neutral';
  return remaining <= 1 ? 'warn' : 'ok';
}

/**
 * Jobs list. No images in rows at all — that is a hard rule, not a preference
 * (rules/web.md, performance-budget skill).
 *
 * A real <table> with scope'd headers and a caption, so the admin and poster
 * tables are navigable with a screen reader's table commands.
 */
export function JobsTable({ jobs }: { jobs: Row[] }) {
  if (jobs.length === 0) {
    return (
      <EmptyState
        title="No jobs yet"
        body="Post a job and workers nearby can start applying."
        action={
          <Link
            href="/jobs/new"
            className="inline-block rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Post a job
          </Link>
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <caption className="sr-only">
          Your posted jobs, with pay, location, start time and remaining slots.
        </caption>
        <thead>
          <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
            <th scope="col" className="py-2 pr-4 font-medium">
              Job
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Pay
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Where
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Starts
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Slots
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => {
            const remaining = job.slots_remaining ?? 0;
            return (
              <tr key={job.id} className="border-b border-gray-100 align-top">
                <th scope="row" className="py-3 pr-4 font-normal">
                  <Link
                    href={`/jobs/${job.id}`}
                    className="font-medium text-brand-700 underline-offset-2 hover:underline"
                  >
                    {job.title}
                  </Link>
                  <span className="mt-0.5 block font-mono text-xs text-gray-500">
                    {job.short_code ?? '—'}
                  </span>
                </th>
                <td className="py-3 pr-4">
                  <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
                </td>
                <td className="py-3 pr-4 text-gray-700">{job.area}</td>
                <td className="py-3 pr-4 text-gray-700">{formatWhen(job.starts_at)}</td>
                <td className="py-3 pr-4">
                  <Badge
                    tone={slotsTone(remaining)}
                    srText={
                      remaining === 0
                        ? 'All slots filled'
                        : `${remaining} ${remaining === 1 ? 'slot' : 'slots'} still open`
                    }
                  >
                    {remaining === 0 ? 'Filled' : `${remaining} left`}
                  </Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
