import Link from 'next/link';
import { notFound } from 'next/navigation';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { Pay } from '@/components/Pay';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApplicantList } from './ApplicantList';
import { DraftCleanup } from '@/components/DraftCleanup';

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
          <Link href="/jobs" className="text-sm font-medium underline">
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
      <nav aria-label="Breadcrumb" className="mb-3 text-sm">
        <Link href="/jobs" className="text-copper underline-offset-2 hover:underline">
          ← My jobs
        </Link>
      </nav>

      <header className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="display text-2xl">{job.title}</h1>
          <Badge
            tone={remaining === 0 ? 'neutral' : remaining <= 1 ? 'warn' : 'ok'}
            srText={
              remaining === 0 ? 'All slots filled' : `${remaining} of ${job.slots} slots still open`
            }
          >
            {remaining === 0 ? 'Filled' : `${remaining} of ${job.slots} left`}
          </Badge>
        </div>
        {job.short_code ? (
          <p className="mt-1 text-sm text-muted">
            USSD code <span className="font-mono font-medium">{job.short_code}</span>
          </p>
        ) : null}
      </header>

      <dl className="card mb-8 grid gap-x-8 gap-y-3 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium text-muted">Pay</dt>
          <dd className="mt-0.5 text-paper">
            <Pay pesewas={job.pay_amount_pesewas} unit={job.pay_unit} />
          </dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Starts</dt>
          <dd className="mt-0.5 text-paper">{formatWhen(job.starts_at)}</dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Where</dt>
          <dd className="mt-0.5 text-paper">
            {job.area}
            {job.landmark ? <span className="text-muted"> — {job.landmark}</span> : null}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Workers needed</dt>
          <dd className="mt-0.5 text-paper">{job.slots}</dd>
        </div>
        {job.description ? (
          <div className="sm:col-span-2">
            <dt className="font-medium text-muted">Details</dt>
            <dd className="mt-0.5 max-w-prose whitespace-pre-line text-paper">
              {job.description}
            </dd>
          </div>
        ) : null}
      </dl>

      <section aria-labelledby="applicants-heading">
        <h2 id="applicants-heading" className="display mb-1 text-lg">
          Applicants
        </h2>
        <p className="mb-3 text-sm text-muted">
          {applicants.length === 0
            ? 'Nobody has applied yet.'
            : applicantsRes.data?.next_cursor
              ? 'Newest applicants first. More are below.'
              : `${applicants.length} ${applicants.length === 1 ? 'person has' : 'people have'} applied.`}
        </p>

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
          />
        )}
      </section>
      {/* Clears the on-device draft this job was posted from, if any. */}
      <DraftCleanup />
    </>
  );
}
