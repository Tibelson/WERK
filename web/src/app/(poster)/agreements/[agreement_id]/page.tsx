import Link from 'next/link';
import { notFound } from 'next/navigation';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { Pay } from '@/components/Pay';
import { BackLink } from '@/components/BackLink';
import { Badge } from '@/components/ui/Badge';
import { ContactCard } from '@/components/ui/ContactCard';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { StepTracker } from '@/components/ui/StepTracker';
import { Timeline } from '@/components/ui/Timeline';
import { DetailRow, TintCard } from '@/components/ui/TintCard';
import { AgreementActions } from './AgreementActions';
import { RatingForm } from './RatingForm';
import { newIdempotencyKey } from '@/lib/idempotency';
import { formatDuration } from '@/lib/duration';
import { agreementStatus, agreementSteps, timeline } from '@/lib/progress';
import { formatWhenLong } from '@/lib/when';

export const dynamic = 'force-dynamic';

export default async function AgreementPage({
  params,
}: {
  params: Promise<{ agreement_id: string }>;
}) {
  const { agreement_id } = await params;
  const api = await authedApi({ from: `/agreements/${encodeURIComponent(agreement_id)}` });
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
          <Link href="/jobs" className="inline-flex min-h-11 items-center font-medium underline">
            Back to my jobs
          </Link>
        }
      />
    );
  }

  const c = data.completion;
  const bothConfirmed = !!c?.is_complete;
  const blocked = !!c?.has_open_report;
  const status = agreementStatus(data, 'poster');

  return (
    <>
      <BackLink href="/jobs">My jobs</BackLink>

      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {data.short_code ? (
            <p className="leading-snug">
              <span className="eyebrow block">Job code</span>{' '}
              <span className="font-mono font-bold">{data.short_code}</span>
            </p>
          ) : null}
          <Badge tone={status.tone}>{status.text}</Badge>
        </div>
        <h1 className="display mt-4 wrap-anywhere text-[1.75rem]">
          {data.job_title ?? 'Agreement'}
        </h1>
        <p className="mt-1.5 text-xl">
          <Pay pesewas={data.pay_amount_pesewas} unit={data.pay_unit} />
        </p>
      </header>

      <div className="my-7">
        <StepTracker steps={agreementSteps(data, 'poster')} />
        {blocked ? (
          <p className="mt-5 flex items-start gap-2 text-sm font-medium text-pending">
            <Icon name="report" size={18} className="mt-px" />
            <span>On hold · a report is open. A WERK admin will review it.</span>
          </p>
        ) : null}
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {/* The frozen snapshot. These are the terms a dispute is settled on, so
              they are presented as a record, not as editable fields. */}
          <TintCard
            id="terms-heading"
            title="Agreed terms"
            footer={
              <p className="text-xs">
                These terms were frozen when you accepted the worker. Editing the job later does
                not change them.
              </p>
            }
          >
            <DetailRow label="Pay">
              <Pay pesewas={data.pay_amount_pesewas} unit={data.pay_unit} />
            </DetailRow>
            <DetailRow label="When">{formatWhenLong(data.starts_at)}</DetailRow>
            {data.duration_minutes ? (
              <DetailRow label="How long">{formatDuration(data.duration_minutes)}</DetailRow>
            ) : null}
            <DetailRow label="Where">{data.location_text ?? '—'}</DetailRow>
            <DetailRow label="Agreed">{formatWhenLong(data.accepted_at)}</DetailRow>
          </TintCard>
          <ContactCard role="Worker" phone={data.contact_phone} />
        </div>

        <div className="min-w-0 space-y-8">
          <section aria-labelledby="activity-heading">
            <h2 id="activity-heading" className="display mb-3 text-xl">
              Activity
            </h2>
            <Timeline events={timeline(data, 'poster')} />
          </section>

          <section aria-labelledby="actions-heading">
            <h2 id="actions-heading" className="display mb-3 text-xl">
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
            <section aria-labelledby="rating-heading">
              <h2 id="rating-heading" className="display mb-3 text-xl">
                Rate the worker
              </h2>
              {data.can_rate ? (
                // One key per page render = one per rating intent; retries reuse it.
                <RatingForm agreementId={agreement_id} idempotencyKey={newIdempotencyKey()} />
              ) : (
                <p className="flex items-center gap-2 text-sm text-ink">
                  <Icon name="tick" strokeWidth={2.5} className="text-ok" />
                  You have rated this worker. Thank you.
                </p>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
