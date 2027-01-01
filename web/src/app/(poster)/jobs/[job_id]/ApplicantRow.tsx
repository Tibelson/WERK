'use client';

import { useActionState } from 'react';
import type { Applicant } from '@/lib/api/client';
import { acceptApplicant, rejectApplicant, type DecisionState } from './actions';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, VerifiedBadge } from '@/components/ui/Badge';

/**
 * One applicant, with Accept / Decline.
 *
 * The poster sees what they need to choose a worker — name, rating, jobs
 * completed, verification tier. Never the ID number or ID image
 * (privacy-review skill).
 */
export function ApplicantRow({
  applicant,
  jobId,
  isFull,
}: {
  applicant: Applicant;
  jobId: string;
  /** Every place is taken: Accept makes way for a line that says so. */
  isFull: boolean;
}) {
  const [acceptState, accept, accepting] = useActionState<DecisionState, FormData>(
    acceptApplicant,
    {},
  );
  const [rejectState, reject, rejecting] = useActionState<DecisionState, FormData>(
    rejectApplicant,
    {},
  );

  const busy = accepting || rejecting;
  // The list is client state, so after a decision the row follows the server's
  // answer rather than waiting for a full reload.
  const status = acceptState.ok ? 'accepted' : rejectState.ok ? 'rejected' : applicant.status;
  const message = acceptState.error ?? rejectState.error ?? acceptState.ok ?? rejectState.ok;
  const isError = !!(acceptState.error ?? rejectState.error);
  const name = applicant.name ?? 'Worker';

  return (
    <li className="card p-4">
      <div className="flex items-start gap-3">
        <Avatar name={applicant.name} size={46} />
        <div className="min-w-0 flex-1">
          <p className="wrap-anywhere font-semibold leading-snug text-ink">{name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {applicant.rating_avg != null ? (
              <span>
                <span aria-hidden="true" className="font-semibold text-ink">
                  <span className="text-copper">★</span> {applicant.rating_avg.toFixed(1)}
                </span>
                <span className="sr-only">Rated {applicant.rating_avg.toFixed(1)} out of 5</span>
              </span>
            ) : (
              <span>No ratings yet</span>
            )}
            <span>
              {applicant.jobs_completed} {applicant.jobs_completed === 1 ? 'job' : 'jobs'} done
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <VerifiedBadge tier={applicant.verification_tier} />
            {status === 'pending' ? null : <DecisionBadge status={status} />}
          </div>
        </div>
      </div>

      {applicant.message ? (
        <p className="mt-3 max-w-prose wrap-anywhere text-sm text-ink">
          &ldquo;{applicant.message}&rdquo;
        </p>
      ) : null}

      {status === 'pending' ? (
        <>
          {isFull ? (
            <p className="mt-3 text-sm text-muted">
              All places are filled. You can still decline.
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {isFull ? null : (
              <form action={accept} className="flex-1">
                <input type="hidden" name="application_id" value={applicant.application_id} />
                <input type="hidden" name="job_id" value={jobId} />
                <input type="hidden" name="name" value={name} />
                <button type="submit" disabled={busy} className="btn-primary sm:w-full">
                  {accepting ? 'Accepting…' : 'Accept'}
                </button>
              </form>
            )}
            <form action={reject} className="flex-1">
              <input type="hidden" name="application_id" value={applicant.application_id} />
              <input type="hidden" name="job_id" value={jobId} />
              <button type="submit" disabled={busy} className="btn-secondary w-full">
                {rejecting ? 'Declining…' : 'Decline'}
              </button>
            </form>
          </div>
        </>
      ) : null}

      {message ? (
        <p
          role={isError ? 'alert' : 'status'}
          className={`mt-3 text-sm font-medium ${isError ? 'text-danger' : 'text-ok'}`}
        >
          {message}
        </p>
      ) : null}
    </li>
  );
}

function DecisionBadge({ status }: { status: Exclude<Applicant['status'], 'pending'> }) {
  if (status === 'accepted') return <Badge tone="ok">Accepted</Badge>;
  return <Badge>{status === 'withdrawn' ? 'Withdrawn' : 'Declined'}</Badge>;
}
