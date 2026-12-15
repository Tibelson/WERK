import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { VerificationList } from './VerificationList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ID queue — WERK admin' };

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

  const tabs = [
    { key: 'pending', label: 'Pending' },
    { key: 'approved', label: 'Approved' },
    { key: 'rejected', label: 'Rejected' },
  ] as const;

  return (
    <>
      <h1 className="display text-2xl">ID verification queue</h1>
      <p className="mb-4 mt-1 text-sm text-muted">
        Check that the photo matches the ID type and is readable. Every decision is recorded with
        your name.
      </p>

      <nav aria-label="Filter by status" className="mb-4 flex gap-1 border-b border-charcoal">
        {tabs.map((t) => (
          <a
            key={t.key}
            href={`/admin/verifications?status=${t.key}`}
            aria-current={status === t.key ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              status === t.key
                ? 'border-copper text-copper'
                : 'border-transparent text-muted hover:text-paper'
            }`}
          >
            {t.label}
          </a>
        ))}
      </nav>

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
