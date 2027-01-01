import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CodeForm } from './CodeForm';
import { getPendingPhone, getDevCode } from '../actions';
import { maskPhone } from '@/lib/phone';
import { BrandLockup } from '@/components/Brand';
import { Icon } from '@/components/ui/Icon';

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
    <main id="main" className="mx-auto max-w-sm px-4 py-6 sm:py-12">
      <BrandLockup as="p" />
      <h1 className="display mt-6 text-2xl">Enter your code</h1>
      <p className="mt-1.5 text-sm text-muted">
        We sent a 6-digit code to <span className="font-medium text-ink">{maskPhone(phone)}</span>.
      </p>

      {devCode ? (
        <div className="tint-card mt-5">
          <p className="eyebrow flex items-center gap-2 px-3 pb-3 pt-1.5">
            <Icon name="details" size={18} />
            Development mode
          </p>
          <p className="tint-card-sheet text-sm text-ink">
            No real SMS is sent in the sandbox. Your code is{' '}
            <span className="font-mono text-base font-bold tabular-nums">{devCode}</span>
          </p>
        </div>
      ) : null}

      <CodeForm />
      <Link href="/signin" className="link mt-3 inline-flex min-h-11 items-center text-sm">
        Use a different number
      </Link>
    </main>
  );
}
