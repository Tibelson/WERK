import Link from 'next/link';
import { BrandMark, Wordmark } from '@/components/Brand';

/**
 * Poster dashboard shell. Responsive from a 360px phone browser up — many
 * posters have no laptop (rules/web.md).
 */
export default function PosterLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-4 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-charcoal pb-4">
        <div className="flex items-center gap-3">
          <Link href="/jobs" className="flex items-center gap-2.5 rounded-md">
            <BrandMark height={24} />
            <Wordmark className="text-xl" />
          </Link>
          <span className="text-sm text-muted">Poster dashboard</span>
        </div>
        <nav aria-label="Main">
          <ul className="flex items-center gap-4 text-sm">
            <li>
              <Link href="/jobs" className="font-medium text-paper hover:text-copper">
                My jobs
              </Link>
            </li>
            <li>
              <Link href="/profile" className="font-medium text-paper hover:text-copper">
                Profile
              </Link>
            </li>
            <li>
              <Link href="/jobs/new" className="btn-primary min-h-11 w-auto px-4 py-2 text-sm">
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
