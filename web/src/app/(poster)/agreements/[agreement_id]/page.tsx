import Link from 'next/link';
import { notFound } from 'next/navigation';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { Pay } from '@/components/Pay';
import { Badge } from '@/components/ui/Badge';
import { ErrorState } from '@/components/ui/States';
import { AgreementActions } from './AgreementActions';
import { RatingForm } from './RatingForm';
import { newIdempotencyKey } from '@/lib/idempotency';

export const dynamic = 'force-dynamic';

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Accra',
  }).format(new Date(iso));
}

export default async function AgreementPage({
  params,
}: {
  params: Promise<{ agreement_id: string }>;
}) {
  const { agreement_id } = await params;
  const api = await authedApi();
  const { data, error, response } = await api.GET('/v1/agreements/{agreement_id}', {
    params: { path: { agreement_id } },
  });

  if (response?.status === 404) notFound();

  if (error || !data) {
    const apiError = asApiError(error);
    return (
      <ErrorState
        message={messageForError(apiError?.code, 'Could not load this agreement.')}
        retry={
          <Link href="/jobs" className="text-sm font-medium underline">
            Back to my jobs
          </Link>
        }
      />
    );
  }

  const c = data.completion;
  const bothConfirmed = !!c?.is_complete;
  const blocked = !!c?.has_open_report;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 text-sm">
        <Link href="/jobs" className="text-brand-700 underline-offset-2 hover:underline">
          ← My jobs
        </Link>
      </nav>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{data.job_title ?? 'Agreement'}</h1>
          <p className="mt-1 text-sm text-gray-600">
            Agreed {formatWhen(data.accepted_at)}
            {data.short_code ? (
              <>
                {' · '}
                <span className="font-mono">{data.short_code}</span>
              </>
            ) : null}
          </p>
        </div>
        {blocked ? (
          <Badge tone="warn" srText="A problem has been reported and is under review">
            Problem reported
          </Badge>
        ) : bothConfirmed ? (
          <Badge tone="ok" srText="Both sides confirmed the work is done">
            Completed
          </Badge>
        ) : (
          <Badge tone="info" srText="Waiting for both sides to confirm">
            In progress
          </Badge>
        )}
      </header>

      {/* The frozen snapshot. These are the terms a dispute is settled on, so
          they are presented as a record, not as editable fields. */}
      <section aria-labelledby="terms-heading" className="mb-8">
        <h2 id="terms-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Agreed terms
        </h2>
        <dl className="grid gap-x-8 gap-y-3 rounded-lg border border-gray-200 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-gray-500">Pay</dt>
            <dd className="mt-0.5">
              <Pay pesewas={data.pay_amount_pesewas} unit={data.pay_unit} />
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Starts</dt>
            <dd className="mt-0.5 text-gray-900">{formatWhen(data.starts_at)}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Where</dt>
            <dd className="mt-0.5 text-gray-900">{data.location_text ?? '—'}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Worker contact</dt>
            <dd className="mt-0.5 text-gray-900">
              {data.contact_phone ? (
                <a href={`tel:${data.contact_phone}`} className="text-brand-700 underline">
                  Call the worker
                </a>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-gray-500">
          These terms were frozen when you accepted the worker. Editing the job later does not
          change them.
        </p>
      </section>

      <section aria-labelledby="progress-heading" className="mb-8">
        <h2 id="progress-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Progress
        </h2>
        <ul className="space-y-2 text-sm">
          <ConfirmLine label="You confirmed the work is done" at={c?.poster_confirmed_at} />
          <ConfirmLine label="Worker confirmed the work is done" at={c?.worker_confirmed_at} />
          <ConfirmLine label="You marked the pay as sent" at={c?.poster_marked_paid_at} />
          <ConfirmLine label="Worker confirmed they were paid" at={c?.worker_confirmed_paid_at} />
        </ul>
      </section>

      <section aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
          What now
        </h2>
        <AgreementActions
          agreementId={agreement_id}
          alreadyConfirmed={!!c?.poster_confirmed_at}
          alreadyMarkedPaid={!!c?.poster_marked_paid_at}
          blockedByReport={blocked}
        />
      </section>

      {bothConfirmed ? (
        <section aria-labelledby="rating-heading" className="mt-8">
          <h2
            id="rating-heading"
            className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500"
          >
            Rate the worker
          </h2>
          {data.can_rate ? (
            // One key per page render = one per rating intent; retries reuse it.
            <RatingForm agreementId={agreement_id} idempotencyKey={newIdempotencyKey()} />
          ) : (
            <p className="text-sm text-gray-700">
              <span aria-hidden="true" className="text-ok-700">
                ✓{' '}
              </span>
              You have rated this worker. Thank you.
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}

/** One confirmation line. Status is text + icon, never colour alone. */
function ConfirmLine({ label, at }: { label: string; at?: string | null }) {
  const done = !!at;
  return (
    <li className="flex items-start gap-2">
      <span aria-hidden="true" className={done ? 'text-ok-700' : 'text-gray-400'}>
        {done ? '✓' : '○'}
      </span>
      <span className={done ? 'text-gray-900' : 'text-gray-500'}>
        {label}
        <span className="sr-only">{done ? ' — done' : ' — not yet'}</span>
      </span>
    </li>
  );
}
