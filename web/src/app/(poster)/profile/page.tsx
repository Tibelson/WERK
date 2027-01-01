import Link from 'next/link';
import { messageForError, asApiError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { Avatar, givenName } from '@/components/ui/Avatar';
import { VerifiedBadge } from '@/components/ui/Badge';
import { ErrorState } from '@/components/ui/States';
import { DetailRow, TintCard } from '@/components/ui/TintCard';
import { ProfileForm } from './ProfileForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile — WERK' };

/**
 * The poster's own profile. Shows only what WERK holds and what workers see;
 * the phone number is the sign-in identity and cannot be changed here.
 */
export default async function ProfilePage() {
  const api = await authedApi({ from: '/profile' });
  const { data: me, error, response } = await api.GET('/v1/me');

  if (error || !me) {
    return (
      <>
        <h1 className="display mb-4 text-2xl">Your profile</h1>
        <ErrorState
          message={messageForError(
            asApiError(error)?.code,
            `Could not load your profile (${response?.status ?? 'no response'}).`,
          )}
          retry={
            <Link href="/profile" className="link inline-flex min-h-11 items-center text-sm">
              Try again
            </Link>
          }
        />
      </>
    );
  }

  return (
    <div className="max-w-xl">
      <h1 className="display text-2xl">Your profile</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        What workers see when they look at your jobs.
      </p>

      <div className="space-y-4">
        <div className="card flex items-center gap-4 p-4">
          <Avatar name={me.name} size={56} />
          <div className="min-w-0">
            <p className="text-lg font-bold leading-snug wrap-anywhere text-ink">
              {givenName(me.name) ?? 'Poster'}
            </p>
            {me.area ? <p className="text-sm wrap-anywhere text-muted">{me.area}</p> : null}
          </div>
        </div>

        <TintCard
          id="account-heading"
          title="Account"
          icon="person"
          footer="Your phone number is how you sign in, so it cannot be changed here."
        >
          <DetailRow label="Phone">
            <span className="tabular-nums">{me.phone}</span>
          </DetailRow>
          <DetailRow label="Verification">
            <VerifiedBadge tier={me.verification_tier} />
          </DetailRow>
          <DetailRow label="Rating from workers">
            {me.rating_avg != null ? (
              <>
                <span aria-hidden="true">
                  <span className="text-copper">★</span> {me.rating_avg.toFixed(1)}
                </span>
                <span className="sr-only">Rated {me.rating_avg.toFixed(1)} out of 5</span>
              </>
            ) : (
              'No ratings yet'
            )}
          </DetailRow>
          <DetailRow label="Jobs completed">{me.jobs_completed ?? 0}</DetailRow>
        </TintCard>
      </div>

      <section aria-labelledby="edit-heading" className="mt-8">
        <h2 id="edit-heading" className="eyebrow mb-2 px-4">
          Edit details
        </h2>
        <ProfileForm name={me.name ?? ''} area={me.area ?? ''} />
      </section>

      <section aria-labelledby="delete-heading" className="mt-8">
        <h2 id="delete-heading" className="eyebrow mb-2 px-4">
          Delete account
        </h2>
        <div className="card p-4">
          <p className="mb-4 text-sm text-muted">
            Erases your phone number, name and ID. Finished agreements and ratings stay, shown as
            &ldquo;Deleted user&rdquo;. You will see the details before anything is deleted.
          </p>
          <Link href="/profile/delete" className="btn-danger w-full sm:w-auto">
            Delete account
          </Link>
        </div>
      </section>
    </div>
  );
}
