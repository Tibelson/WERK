import { PhoneForm } from './PhoneForm';
import { BrandLockup } from '@/components/Brand';
import { ClearLocalData } from '@/components/ClearLocalData';

export const metadata = { title: 'Sign in — WERK' };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const deleted = (await searchParams).deleted === '1';
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <BrandLockup />
      {deleted ? (
        <>
          <p role="status" className="card mt-8 border border-ok/40 px-4 py-3 text-sm text-paper">
            Your account has been deleted. Finished agreements and ratings remain, shown as
            &ldquo;Deleted user&rdquo;.
          </p>
          <ClearLocalData />
        </>
      ) : null}
      <p className="mt-8 text-sm text-muted">
        Sign in with your phone number. We&rsquo;ll text you a 6-digit code.
      </p>
      <PhoneForm />
      <p className="mt-6 text-xs text-muted">
        Signing in needs a network connection. Everything else in WERK keeps working offline.
      </p>
    </main>
  );
}
