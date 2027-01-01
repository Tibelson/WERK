import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';

/** The way back to the list, at the top of a job or an agreement. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3">
      <Link
        href={href}
        className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-full pl-1 pr-3 font-medium text-ink"
      >
        <Icon name="back" />
        {children}
      </Link>
    </nav>
  );
}
