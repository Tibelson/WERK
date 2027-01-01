import { PhoneForm } from './PhoneForm';
import { BrandLockup } from '@/components/Brand';
import { ClearLocalData } from '@/components/ClearLocalData';
import { Icon } from '@/components/ui/Icon';

export const metadata = { title: 'Sign in — WERK' };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const deleted = (await searchParams).deleted === '1';
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-6 sm:py-12">
      <BrandLockup />
      {deleted ? (
        <>
          <p
            role="status"
            className="mt-6 flex items-start gap-2 rounded-card bg-ok-soft px-4 py-3 text-sm text-ink"
          >
            <Icon name="tick" size={18} strokeWidth={2.25} className="mt-px text-ok" />
            <span>
              Your account has been deleted. Finished agreements and ratings remain, shown as
              &ldquo;Deleted user&rdquo;.
            </span>
          </p>
          <ClearLocalData />
        </>
      ) : null}
      <h2 className="display mt-6 text-xl">Sign in with your phone number</h2>
      <p className="mt-1.5 text-sm text-muted">We&rsquo;ll text you a 6-digit code.</p>
      <PhoneForm />
      <p className="mt-5 text-[0.8125rem] text-muted">
        Signing in needs a network connection. Everything else in WERK keeps working offline.
      </p>
    </main>
  );
}
