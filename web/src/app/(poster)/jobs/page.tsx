import Link from 'next/link';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { JobsList } from './JobsList';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { openPlaces } from '@/lib/places';

export const dynamic = 'force-dynamic';

/**
 * Jobs list. A server component: the first paint is HTML, so the page is useful
 * on a slow connection before any JavaScript arrives (web-page skill).
 *
 * `fields=compact` keeps the payload to list-row fields only.
 */
export default async function JobsPage() {
  const api = await authedApi({ from: '/jobs' });
  const { data, error, response } = await api.GET('/v1/jobs', {
    params: { query: { fields: 'compact' } },
  });

  if (error || !data) {
    const apiError = asApiError(error);
    return (
      <>
        <PageHeading />
        <ErrorState
          message={messageForError(
            apiError?.code,
            `Could not load jobs (${response?.status ?? 'no response'}).`,
          )}
          retry={
            <Link href="/jobs" className="inline-flex min-h-11 items-center font-medium underline">
              Try again
            </Link>
          }
        />
      </>
    );
  }

  // With more pages the loaded count is not the total, so don't show it.
  const isWholeList = !data.next_cursor;
  return (
    <>
      <PageHeading count={isWholeList ? data.items.length : undefined} />
      {/* With no jobs at all, the empty state below asks for the first one. */}
      {data.items.length > 0 ? (
        <Hero open={isWholeList ? openPlaces(data.items) : undefined} />
      ) : null}
      <JobsList initialItems={data.items} nextCursor={data.next_cursor} />
    </>
  );
}

function PageHeading({ count }: { count?: number }) {
  return (
    <div className="mb-5">
      <h1 className="display text-[1.75rem]">My jobs</h1>
      <p className="mt-1 text-sm text-muted">
        {count === undefined
          ? 'Jobs you have posted.'
          : `${count} ${count === 1 ? 'job' : 'jobs'} posted.`}
      </p>
    </div>
  );
}

/** `open` is left out when the list goes on past this page and the total isn't known. */
function Hero({ open }: { open?: { places: number; jobs: number } }) {
  return (
    <section
      aria-label="Post a job"
      className="hero mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 p-5 sm:p-6"
    >
      {open ? (
        <p>
          <span className="eyebrow block">Places still open</span>{' '}
          <span className="display mt-1 block text-4xl tabular-nums">{open.places}</span>{' '}
          <span className="mt-1 block text-sm text-muted-on-ink">
            {open.places === 0
              ? 'No upcoming job needs workers.'
              : `across ${open.jobs} ${open.jobs === 1 ? 'job' : 'jobs'}`}
          </span>
        </p>
      ) : (
        <p>
          <span className="display block text-2xl">Need a worker?</span>{' '}
          <span className="mt-1 block text-sm text-muted-on-ink">
            Post a job and workers nearby can start applying.
          </span>
        </p>
      )}
      <Link href="/jobs/new" className="btn-pill w-full sm:w-auto">
        <Icon name="add" />
        Post a job
      </Link>
    </section>
  );
}
