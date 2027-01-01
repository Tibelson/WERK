import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { FilterTabs } from '../FilterTabs';
import { VerificationList } from './VerificationList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ID queue — WERK admin' };

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const;

export default async function VerificationQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: 'pending' | 'approved' | 'rejected' }>;
}) {
  const raw = (await searchParams).status;
  // An unknown ?status= falls back to the default tab instead of a 400.
  const status = (['pending', 'approved', 'rejected'] as const).find((s) => s === raw) ?? 'pending';
  const api = await authedApi({ from: `/admin/verifications?status=${status}` });
  const { data, error, response } = await api.GET('/v1/admin/verifications', {
    params: { query: { status } },
  });

  return (
    <>
      <h1 className="display text-[1.75rem]">ID verification queue</h1>
      <p className="mb-5 mt-1 max-w-prose text-sm text-muted">
        Check that the photo matches the ID type and is readable. Every decision is recorded with
        your name.
      </p>

      <FilterTabs path="/admin/verifications" tabs={TABS} active={status} />

      {error || !data ? (
        <ErrorState
          message={messageForError(
            asApiError(error)?.code,
            `Could not load the queue (${response?.status ?? 'no response'}).`,
          )}
        />
      ) : (
        // Always mounted, even when empty, and keyed on the tab: a refresh after
        // a decision must not unmount the list and drop the decided row's
        // confirmation. The list renders its own empty state.
        <VerificationList
          key={status}
          status={status}
          initialItems={data.items}
          nextCursor={data.next_cursor}
          empty={
            <EmptyState
              title={status === 'pending' ? 'Nothing waiting' : `No ${status} submissions`}
              body={status === 'pending' ? 'New ID submissions will appear here.' : undefined}
            />
          }
        />
      )}
    </>
  );
}
