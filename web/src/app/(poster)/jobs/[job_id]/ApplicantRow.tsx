'use client';

import { useActionState } from 'react';
import type { Applicant } from '@/lib/api/client';
import { acceptApplicant, rejectApplicant, type DecisionState } from './actions';
import { VerifiedBadge } from '@/components/ui/Badge';

/**
 * One applicant, with Accept / Decline.
 *
 * The poster sees what they need to choose a worker — name, rating, jobs
 * completed, verification tier. Never the ID number or ID image
 * (privacy-review skill).
 */
export function ApplicantRow({ applicant, jobId }: { applicant: Applicant; jobId: string }) {
  const [acceptState, accept, accepting] = useActionState<DecisionState, FormData>(
    acceptApplicant,
    {},
  );
  const [rejectState, reject, rejecting] = useActionState<DecisionState, FormData>(
    rejectApplicant,
    {},
  );

  const busy = accepting || rejecting;
  const decided = applicant.status !== 'pending';
  const message = acceptState.error ?? rejectState.error ?? acceptState.ok ?? rejectState.ok;
  const isError = !!(acceptState.error ?? rejectState.error);
  const name = applicant.name ?? 'Worker';

  return (
    <li className="border-b border-gray-100 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-gray-900">{name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <VerifiedBadge tier={applicant.verification_tier} />
            <span>
              {applicant.rating_avg != null ? (
                <>
                  <span aria-hidden="true">★ {applicant.rating_avg.toFixed(1)}</span>
                  <span className="sr-only">
                    Rated {applicant.rating_avg.toFixed(1)} out of 5
                  </span>
                </>
              ) : (
                'No ratings yet'
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {applicant.jobs_completed} {applicant.jobs_completed === 1 ? 'job' : 'jobs'} done
            </span>
          </p>
          {applicant.message ? (
            <p className="mt-1 max-w-prose text-sm text-gray-700">
              &ldquo;{applicant.message}&rdquo;
            </p>
          ) : null}
        </div>

        {decided ? (
          <p className="text-sm font-medium text-gray-600">
            {applicant.status === 'accepted' ? 'Accepted' : 'Declined'}
          </p>
        ) : (
          <div className="flex shrink-0 gap-2">
            <form action={accept}>
              <input type="hidden" name="application_id" value={applicant.application_id} />
              <input type="hidden" name="job_id" value={jobId} />
              <input type="hidden" name="name" value={name} />
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {accepting ? 'Accepting…' : 'Accept'}
              </button>
            </form>
            <form action={reject}>
              <input type="hidden" name="application_id" value={applicant.application_id} />
              <input type="hidden" name="job_id" value={jobId} />
              <button
                type="submit"
                disabled={busy}
                className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
              >
                {rejecting ? 'Declining…' : 'Decline'}
              </button>
            </form>
          </div>
        )}
      </div>

      {message ? (
        <p
          role={isError ? 'alert' : 'status'}
          className={`mt-2 text-sm ${isError ? 'text-danger-700' : 'text-ok-700'}`}
        >
          {message}
        </p>
      ) : null}
    </li>
  );
}
