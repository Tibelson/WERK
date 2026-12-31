import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { FilterTabs } from '../FilterTabs';
import { ReportList } from './ReportList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports — WERK admin' };

const TABS = [
  { key: 'open', label: 'Open' },
  { key: 'resolved', label: 'Resolved' },
] as const;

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
      <h1 className="display text-[1.75rem]">Reports</h1>
      <p className="mb-5 mt-1 max-w-prose text-sm text-muted">
        While a report is open, completion and payment are frozen for that agreement.
      </p>

      <FilterTabs path="/admin/reports" tabs={TABS} active={status} />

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
