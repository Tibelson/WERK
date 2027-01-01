import { BrandLink } from '@/components/Brand';
import { MainNav } from '@/components/MainNav';

export const metadata = { title: 'WERK admin' };

/**
 * Admin shell. Staff-only; every action in here is audited server-side
 * (observability skill).
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-16">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <BrandLink href="/admin/verifications" area="Admin" />
        <MainNav area="admin" />
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
