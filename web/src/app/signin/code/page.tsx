import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CodeForm } from './CodeForm';
import { getPendingPhone, getDevCode } from '../actions';
import { maskPhone } from '@/lib/phone';
import { BrandLockup } from '@/components/Brand';

export const metadata = { title: 'Enter your code — WERK' };

export default async function CodePage() {
  // The number comes from the httpOnly cookie set by requestOtp, never a query
  // param, so it stays out of logs and history.
  const phone = await getPendingPhone();
  if (!phone) redirect('/signin');

  // Development only — null in production, and absent entirely when the
  // backend is running with NODE_ENV=production.
  const devCode = await getDevCode();

  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <BrandLockup as="p" />
      <h1 className="display mt-8 text-2xl">Enter your code</h1>
      <p className="mt-1 text-sm text-muted">
        We sent a 6-digit code to <span className="font-medium text-paper">{maskPhone(phone)}</span>.
      </p>

      {devCode ? (
        <div
          className="mt-4 rounded-[14px] border-2 border-dashed border-pending bg-pending/10 px-4 py-3 text-sm text-pending"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
              <path d="M8 1.5 15 14H1zM7.3 6v4h1.4V6zm0 5v1.4h1.4V11z" />
            </svg>
            Development mode
          </p>
          <p className="mt-0.5">
            No real SMS is sent in the sandbox. Your code is{' '}
            <span className="font-mono text-base font-bold tabular-nums text-paper">{devCode}</span>
          </p>
        </div>
      ) : null}

      <CodeForm />
      <Link href="/signin" className="mt-6 inline-block text-sm font-medium text-copper underline underline-offset-2">
        Use a different number
      </Link>
    </main>
  );
}
