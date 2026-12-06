import { PhoneForm } from './PhoneForm';

export const metadata = { title: 'Sign in — WERK' };

export default function SignInPage() {
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-bold tracking-tight text-brand-700">WERK</h1>
      <p className="mt-1 text-sm text-gray-600">
        Sign in with your phone number. We&rsquo;ll text you a 6-digit code.
      </p>
      <PhoneForm />
      <p className="mt-6 text-xs text-gray-500">
        Signing in needs a network connection. Everything else in WERK keeps working offline.
      </p>
    </main>
  );
}
