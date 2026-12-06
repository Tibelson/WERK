import Link from 'next/link';

export const metadata = { title: 'WERK admin' };

/**
 * Admin shell. Staff-only; every action in here is audited server-side
 * (observability skill).
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div className="flex items-baseline gap-3">
          <Link href="/admin/verifications" className="text-xl font-bold tracking-tight text-brand-700">
            WERK
          </Link>
          <span className="rounded bg-gray-900 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
            Admin
          </span>
        </div>
        <nav aria-label="Admin">
          <ul className="flex items-center gap-4 text-sm">
            <li>
              <Link href="/admin/verifications" className="font-medium text-gray-700 hover:text-brand-700">
                ID queue
              </Link>
            </li>
            <li>
              <Link href="/admin/reports" className="font-medium text-gray-700 hover:text-brand-700">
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
