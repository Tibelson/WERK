import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CodeForm } from './CodeForm';
import { getPendingPhone } from '../actions';
import { maskPhone } from '@/lib/phone';

export const metadata = { title: 'Enter your code — WERK' };

export default async function CodePage() {
  // The number comes from the httpOnly cookie set by requestOtp, never a query
  // param, so it stays out of logs and history.
  const phone = await getPendingPhone();
  if (!phone) redirect('/signin');

  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-bold tracking-tight text-brand-700">Enter your code</h1>
      <p className="mt-1 text-sm text-gray-600">
        We sent a 6-digit code to <span className="font-medium">{maskPhone(phone)}</span>.
      </p>
      <CodeForm />
      <Link href="/signin" className="mt-6 inline-block text-sm font-medium underline">
        Use a different number
      </Link>
    </main>
  );
}
