import Link from 'next/link';

/**
 * Poster dashboard shell. Responsive from a 360px phone browser up — many
 * posters have no laptop (rules/web.md).
 */
export default function PosterLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-4 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div className="flex items-baseline gap-3">
          <Link href="/jobs" className="text-xl font-bold tracking-tight text-brand-700">
            WERK
          </Link>
          <span className="text-sm text-gray-500">Poster dashboard</span>
        </div>
        <nav aria-label="Main">
          <ul className="flex items-center gap-4 text-sm">
            <li>
              <Link href="/jobs" className="font-medium text-gray-700 hover:text-brand-700">
                My jobs
              </Link>
            </li>
            <li>
              <Link href="/profile" className="font-medium text-gray-700 hover:text-brand-700">
                Profile
              </Link>
            </li>
            <li>
              <Link
                href="/jobs/new"
                className="rounded-md bg-brand-600 px-3 py-2 font-medium text-white hover:bg-brand-700"
              >
                Post a job
              </Link>
            </li>
          </ul>
        </nav>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
