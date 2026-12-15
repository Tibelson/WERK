import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ReportList } from './ReportList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports — WERK admin' };

export default async function ReportsQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: 'open' | 'resolved' }>;
}) {
  const raw = (await searchParams).status;
  // An unknown ?status= falls back to the default tab instead of a 400.
  const status = (['open', 'resolved'] as const).find((s) => s === raw) ?? 'open';
  const api = await authedApi({ from: `/admin/reports?status=${status}` });
  const { data, error, response } = await api.GET('/v1/admin/reports', {
    params: { query: { status } },
  });

  return (
    <>
      <h1 className="display text-2xl">Reports</h1>
      <p className="mb-4 mt-1 text-sm text-muted">
        While a report is open, completion and payment are frozen for that agreement.
      </p>

      <nav aria-label="Filter by status" className="mb-4 flex gap-1 border-b border-charcoal">
        {(['open', 'resolved'] as const).map((s) => (
          <a
            key={s}
            href={`/admin/reports?status=${s}`}
            aria-current={status === s ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize ${
              status === s
                ? 'border-copper text-copper'
                : 'border-transparent text-muted hover:text-paper'
            }`}
          >
            {s}
          </a>
        ))}
      </nav>

      {error || !data ? (
        <ErrorState
          message={messageForError(
            asApiError(error)?.code,
            `Could not load reports (${response?.status ?? 'no response'}).`,
          )}
        />
      ) : (
        // Always mounted, even when empty: see the ID queue page.
        <ReportList
          key={status}
          status={status}
          initialItems={data.items}
          nextCursor={data.next_cursor}
          empty={
            <EmptyState
              title={status === 'open' ? 'No open reports' : 'No resolved reports'}
              body={status === 'open' ? 'Nothing needs attention right now.' : undefined}
            />
          }
        />
      )}
    </>
  );
}
