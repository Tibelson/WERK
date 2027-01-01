import { BrandLink } from '@/components/Brand';
import { MainNav } from '@/components/MainNav';

/**
 * Poster dashboard shell. Responsive from a 360px phone browser up: many
 * posters have no laptop (rules/web.md). On phones the bar floats over the
 * bottom of the page, so the page ends well above it.
 */
export default function PosterLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-16">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <BrandLink href="/jobs" area="Poster dashboard" />
        <MainNav area="poster" />
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
