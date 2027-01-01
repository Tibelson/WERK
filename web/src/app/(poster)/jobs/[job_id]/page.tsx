import Link from 'next/link';
import { notFound } from 'next/navigation';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { Pay } from '@/components/Pay';
import { BackLink } from '@/components/BackLink';
import { PlacesBadge } from '@/components/PlacesBadge';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { DetailRow, TintCard } from '@/components/ui/TintCard';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApplicantList } from './ApplicantList';
import { DraftCleanup } from '@/components/DraftCleanup';
import { formatDuration } from '@/lib/duration';
import { formatWhenLong } from '@/lib/when';
import { CATEGORY_LABELS } from '../new/fields';

export const dynamic = 'force-dynamic';

export default async function JobDetailPage({ params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  const api = await authedApi({ from: `/jobs/${encodeURIComponent(job_id)}` });

  // Both reads in parallel — the applicant list does not depend on the job.
  const [jobRes, applicantsRes] = await Promise.all([
    api.GET('/v1/jobs/{job_id}', { params: { path: { job_id } } }),
    api.GET('/v1/jobs/{job_id}/applications', { params: { path: { job_id } } }),
  ]);

  if (jobRes.response?.status === 404) notFound();

  if (jobRes.error || !jobRes.data) {
    const apiError = asApiError(jobRes.error);
    return (
      <ErrorState
        message={messageForError(apiError?.code, 'Could not load this job.')}
        retry={
          <Link href="/jobs" className="inline-flex min-h-11 items-center font-medium underline">
            Back to my jobs
          </Link>
        }
      />
    );
  }

  const job = jobRes.data;
  const applicants = applicantsRes.data?.items ?? [];
  const remaining = job.slots_remaining ?? 0;

  return (
    <>
      <BackLink href="/jobs">My jobs</BackLink>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <CategoryIcon category={job.category} size={52} />
          {job.short_code ? (
            <p className="leading-snug">
              <span className="eyebrow block">USSD job code</span>{' '}
              <span className="font-mono font-bold">{job.short_code}</span>
            </p>
          ) : null}
          <div className="ml-auto">
            <PlacesBadge remaining={remaining} total={job.slots} />
          </div>
        </div>
        <h1 className="display mt-4 wrap-anywhere text-[1.75rem]">{job.title}</h1>
        <p className="mt-1.5 text-xl">
          <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
        </p>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <div className="min-w-0">
          <TintCard id="details-heading" title="Job details" icon="jobs">
            <DetailRow label="When">{formatWhenLong(job.starts_at)}</DetailRow>
            {job.duration_minutes ? (
              <DetailRow label="How long">{formatDuration(job.duration_minutes)}</DetailRow>
            ) : null}
            <DetailRow label="Where">
              {[job.area, job.landmark].filter(Boolean).join(' · ')}
            </DetailRow>
            <DetailRow label="Workers needed">{job.slots}</DetailRow>
            <DetailRow label="Kind of work">
              {CATEGORY_LABELS[job.category] ?? job.category}
            </DetailRow>
            {job.description ? (
              <DetailRow label="Details" stacked>
                {job.description}
              </DetailRow>
            ) : null}
          </TintCard>
        </div>

        <section aria-labelledby="applicants-heading" className="min-w-0">
          <h2 id="applicants-heading" className="display mb-1 text-xl">
            Applicants
          </h2>
          {applicantsRes.error ? null : (
            <p className="mb-3 text-sm text-muted">
              {applicants.length === 0
                ? 'Nobody has applied yet.'
                : applicantsRes.data?.next_cursor
                  ? 'Newest applicants first. More are below.'
                  : `${applicants.length} ${applicants.length === 1 ? 'person has' : 'people have'} applied.`}
            </p>
          )}

          {applicantsRes.error ? (
            <ErrorState message="Could not load applicants. The job details above are still correct." />
          ) : applicants.length === 0 ? (
            <EmptyState
              title="No applicants yet"
              body="Workers nearby can see this job in the app and on USSD. We'll alert you when someone applies."
            />
          ) : (
            <ApplicantList
              jobId={job_id}
              initialItems={applicants}
              nextCursor={applicantsRes.data?.next_cursor}
              isFull={job.slots_remaining === 0}
            />
          )}
        </section>
      </div>
      {/* Clears the on-device draft this job was posted from, if any. */}
      <DraftCleanup />
    </>
  );
}
