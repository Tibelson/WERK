import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { VerificationRow } from './VerificationRow';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ID queue — WERK admin' };

export default async function VerificationQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: 'pending' | 'approved' | 'rejected' }>;
}) {
  const { status = 'pending' } = await searchParams;
  const api = await authedApi();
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
      <h1 className="text-2xl font-bold tracking-tight">ID verification queue</h1>
      <p className="mb-4 mt-1 text-sm text-gray-600">
        Check that the photo matches the ID type and is readable. Every decision is recorded with
        your name.
      </p>

      <nav aria-label="Filter by status" className="mb-4 flex gap-1 border-b border-gray-200">
        {tabs.map((t) => (
          <a
            key={t.key}
            href={`/admin/verifications?status=${t.key}`}
            aria-current={status === t.key ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              status === t.key
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-gray-600 hover:text-gray-900'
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
      ) : data.items.length === 0 ? (
        <EmptyState
          title={status === 'pending' ? 'Nothing waiting' : `No ${status} submissions`}
          body={
            status === 'pending'
              ? 'New ID submissions will appear here.'
              : undefined
          }
        />
      ) : (
        <ul className="border-t border-gray-200">
          {data.items.map((item) => (
            <VerificationRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </>
  );
}
