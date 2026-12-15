import Link from 'next/link';
import { BrandMark, Wordmark } from '@/components/Brand';

export const metadata = { title: 'WERK admin' };

/**
 * Admin shell. Staff-only; every action in here is audited server-side
 * (observability skill).
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-charcoal pb-4">
        <div className="flex items-center gap-3">
          <Link href="/admin/verifications" className="flex items-center gap-2.5 rounded-md">
            <BrandMark height={24} />
            <Wordmark className="text-xl" />
          </Link>
          <span className="rounded-full border border-charcoal bg-surface px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-paper">
            Admin
          </span>
        </div>
        <nav aria-label="Admin">
          <ul className="flex items-center gap-4 text-sm">
            <li>
              <Link href="/admin/verifications" className="font-medium text-paper hover:text-copper">
                ID queue
              </Link>
            </li>
            <li>
              <Link href="/admin/reports" className="font-medium text-paper hover:text-copper">
                Reports
              </Link>
            </li>
          </ul>
        </nav>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
