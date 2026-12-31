import Link from 'next/link';
import type { JobCompact, Job } from '@/lib/api/client';
import { Pay } from '@/components/Pay';
import { PlacesBadge } from '@/components/PlacesBadge';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { EmptyState } from '@/components/ui/States';
import { formatWhen } from '@/lib/when';

type Row = JobCompact | Job;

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
          <Link href="/jobs/new" className="btn-primary w-auto">
            Post a job
          </Link>
        }
      />
    );
  }

  return (
    <>
      {/* Phone: cards. A table at 360px forces horizontal scrolling to reach
          when it starts and the places left — the two things a poster actually
          checks — and many posters have no laptop (rules/web.md). */}
      <ul role="list" className="space-y-3 sm:hidden">
        {jobs.map((job) => (
          <li key={job.id} className="card relative p-4">
            <div className="flex items-start gap-3">
              <CategoryIcon category={job.category} onCard />
              <div className="min-w-0 flex-1">
                {/* The link covers the card, so all of it can be tapped. */}
                <Link
                  href={`/jobs/${job.id}`}
                  className="wrap-anywhere font-semibold leading-snug text-ink after:absolute after:inset-0 after:rounded-card"
                >
                  {job.title}
                </Link>
                <p className="mt-0.5 text-sm">
                  <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
                </p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-x-4 gap-y-3 text-sm">
              <Fact label="When">{formatWhen(job.starts_at)}</Fact>
              <Fact label="Where">{job.area}</Fact>
              <Fact label="Places left">
                <PlacesBadge remaining={job.slots_remaining ?? 0} />
              </Fact>
              <Fact label="Job code">
                <span className="font-mono">{job.short_code ?? '—'}</span>
              </Fact>
            </dl>
          </li>
        ))}
      </ul>

      {/* Tablet and up: a real table, better for scanning many jobs at once. */}
      <div className="card hidden overflow-x-auto px-4 sm:block">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">
            Your posted jobs, with pay, start time, location and places left.
          </caption>
          <thead>
            <tr className="text-muted">
              {['Job', 'Pay', 'When', 'Where', 'Places left'].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="whitespace-nowrap py-3 pr-4 font-medium last:pr-0"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className="border-t border-line">
                <th scope="row" className="py-3 pr-4 font-normal">
                  <span className="flex items-center gap-3">
                    <CategoryIcon category={job.category} size={40} onCard />
                    <span className="min-w-0">
                      <Link href={`/jobs/${job.id}`} className="link wrap-anywhere font-semibold">
                        {job.title}
                      </Link>
                      <span className="mt-0.5 block font-mono text-xs text-muted">
                        {job.short_code ?? '—'}
                      </span>
                    </span>
                  </span>
                </th>
                <td className="whitespace-nowrap py-3 pr-4">
                  <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
                </td>
                <td className="py-3 pr-4 text-ink">{formatWhen(job.starts_at)}</td>
                <td className="py-3 pr-4 text-ink">{job.area}</td>
                <td className="whitespace-nowrap py-3">
                  <PlacesBadge remaining={job.slots_remaining ?? 0} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 wrap-anywhere font-semibold text-ink">{children}</dd>
    </div>
  );
}
