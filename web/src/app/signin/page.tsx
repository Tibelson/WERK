import { PhoneForm } from './PhoneForm';
import { BrandLockup } from '@/components/Brand';

export const metadata = { title: 'Sign in — WERK' };

export default function SignInPage() {
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <BrandLockup />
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
