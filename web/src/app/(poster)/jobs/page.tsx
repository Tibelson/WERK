import Link from 'next/link';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { JobsList } from './JobsList';
import { ErrorState } from '@/components/ui/States';

export const dynamic = 'force-dynamic';

/**
 * Jobs list. A server component: the first paint is HTML, so the page is useful
 * on a slow connection before any JavaScript arrives (web-page skill).
 *
 * `fields=compact` keeps the payload to list-row fields only.
 */
export default async function JobsPage() {
  const api = await authedApi();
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
            <Link href="/jobs" className="text-sm font-medium underline">
              Try again
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      {/* With more pages the loaded count is not the total, so don't show it. */}
      <PageHeading count={data.next_cursor ? undefined : data.items.length} />
      <JobsList initialItems={data.items} nextCursor={data.next_cursor} />
    </>
  );
}

function PageHeading({ count }: { count?: number }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My jobs</h1>
        <p className="mt-1 text-sm text-gray-600">
          {count === undefined
            ? 'Jobs you have posted.'
            : `${count} ${count === 1 ? 'job' : 'jobs'} posted.`}
        </p>
      </div>
    </div>
  );
}
