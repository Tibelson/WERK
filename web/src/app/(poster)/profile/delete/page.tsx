import Link from 'next/link';
import { DeleteAccountForm } from './DeleteAccountForm';

export const metadata = { title: 'Delete account — WERK' };

/**
 * The confirm step for deleting an account. A page of its own rather than a
 * dialog, so it works with no JavaScript and the poster can read what happens
 * before anything does. The wording follows `DELETE /v1/me` in openapi.yaml.
 */
export default function DeleteAccountPage() {
  return (
    <>
      <h1 className="display text-2xl">Delete your account</h1>
      <p className="mb-5 mt-1 max-w-prose text-sm text-muted">
        This cannot be undone. Read what happens first.
      </p>

      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <section aria-labelledby="erased-heading" className="card p-4 text-sm">
          <h2 id="erased-heading" className="mb-2 text-base font-semibold text-ink">
            Erased now
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-ink">
            <li>Your phone number, name, area and any ID you submitted, with its photo.</li>
            <li>Your open jobs are cancelled and pending applications to them are withdrawn.</li>
            <li>You are signed out everywhere, on every device.</li>
          </ul>
          <p className="mt-3 text-[0.8125rem] text-muted">
            Your phone number becomes free: signing up with it again starts a new account.
          </p>
        </section>

        <section aria-labelledby="kept-heading" className="card p-4 text-sm">
          <h2 id="kept-heading" className="mb-2 text-base font-semibold text-ink">
            Kept
          </h2>
          <ul className="list-disc space-y-1.5 pl-5 text-ink">
            <li>Finished agreements, payment records, reports and ratings.</li>
          </ul>
          <p className="mt-3 text-[0.8125rem] text-muted">
            The workers you hired rely on these. They show &ldquo;Deleted user&rdquo; instead of
            your name, and never your phone number.
          </p>
        </section>
      </div>

      <p className="mt-4 max-w-prose text-sm text-muted">
        If you have accepted workers for a job that is not finished yet, or a report is open,
        finish or report that work first. WERK will tell you if that is the case.
      </p>

      <div className="mt-6 flex max-w-3xl flex-wrap items-center gap-3">
        <DeleteAccountForm />
        <Link href="/profile" className="btn-secondary w-full sm:w-auto">
          Keep my account
        </Link>
      </div>
    </>
  );
}
