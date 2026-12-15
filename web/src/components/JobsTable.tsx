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
            className="btn-primary w-auto text-sm"
          >
            Post a job
          </Link>
        }
      />
    );
  }

  return (
    <>
      {/* Phone: cards. A table at 360px forces horizontal scrolling to reach
          "starts" and "slots" — the two things a poster actually checks — and
          many posters have no laptop (rules/web.md). */}
      <ul className="sm:hidden">
        {jobs.map((job) => {
          const remaining = job.slots_remaining ?? 0;
          return (
            <li key={job.id} className="card mb-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <Link
                  href={`/jobs/${job.id}`}
                  className="font-semibold text-paper underline decoration-charcoal decoration-2 underline-offset-4 hover:decoration-copper"
                >
                  {job.title}
                </Link>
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
              </div>
              <p className="mt-1 text-sm text-paper">
                <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
              </p>
              <p className="mt-0.5 text-sm text-muted">
                {job.area} · {formatWhen(job.starts_at)}
              </p>
              <p className="mt-0.5 font-mono text-xs text-muted">{job.short_code ?? '—'}</p>
            </li>
          );
        })}
      </ul>

      {/* Tablet and up: a real table, better for scanning many jobs at once. */}
      <div className="card hidden overflow-x-auto px-4 sm:block">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">
          Your posted jobs, with pay, location, start time and remaining slots.
        </caption>
        <thead>
          <tr className="text-xs uppercase tracking-wide text-muted">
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
              <tr key={job.id} className="border-t border-charcoal align-top">
                <th scope="row" className="py-3 pr-4 font-normal">
                  <Link
                    href={`/jobs/${job.id}`}
                    className="font-semibold text-paper underline decoration-charcoal decoration-2 underline-offset-4 hover:decoration-copper"
                  >
                    {job.title}
                  </Link>
                  <span className="mt-0.5 block font-mono text-xs text-muted">
                    {job.short_code ?? '—'}
                  </span>
                </th>
                <td className="py-3 pr-4">
                  <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
                </td>
                <td className="py-3 pr-4 text-paper">{job.area}</td>
                <td className="py-3 pr-4 text-paper">{formatWhen(job.starts_at)}</td>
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
    </>
  );
}
