import Link from 'next/link';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { VerifiedBadge } from '@/components/ui/Badge';
import { ErrorState } from '@/components/ui/States';
import { ProfileForm } from './ProfileForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile — WERK' };

/**
 * The poster's own profile. Shows only what WERK holds and what workers see;
 * the phone number is the sign-in identity and cannot be changed here.
 */
export default async function ProfilePage() {
  const api = await authedApi();
  const { data: me, error, response } = await api.GET('/v1/me');

  if (error || !me) {
    return (
      <>
        <h1 className="mb-4 text-2xl font-bold tracking-tight">Your profile</h1>
        <ErrorState
          message={messageForError(
            asApiError(error)?.code,
            `Could not load your profile (${response?.status ?? 'no response'}).`,
          )}
          retry={
            <Link href="/profile" className="text-sm font-medium underline">
              Try again
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Your profile</h1>
      <p className="mb-6 mt-1 text-sm text-gray-600">
        What workers see when they look at your jobs.
      </p>

      <section aria-labelledby="account-heading" className="mb-8">
        <h2
          id="account-heading"
          className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500"
        >
          Account
        </h2>
        <dl className="grid max-w-xl gap-x-8 gap-y-3 rounded-lg border border-gray-200 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium text-gray-500">Phone</dt>
            <dd className="mt-0.5 font-mono text-gray-900">{me.phone}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Verification</dt>
            <dd className="mt-0.5">
              <VerifiedBadge tier={me.verification_tier} />
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Rating from workers</dt>
            <dd className="mt-0.5 text-gray-900">
              {me.rating_avg != null ? (
                <>
                  <span aria-hidden="true">★ {me.rating_avg.toFixed(1)}</span>
                  <span className="sr-only">Rated {me.rating_avg.toFixed(1)} out of 5</span>
                </>
              ) : (
                'No ratings yet'
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-gray-500">Jobs completed</dt>
            <dd className="mt-0.5 text-gray-900">{me.jobs_completed ?? 0}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-gray-500">
          Your phone number is how you sign in, so it cannot be changed here.
        </p>
      </section>

      <section aria-labelledby="edit-heading">
        <h2
          id="edit-heading"
          className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500"
        >
          Edit details
        </h2>
        <ProfileForm name={me.name ?? ''} area={me.area ?? ''} />
      </section>
    </>
  );
}
