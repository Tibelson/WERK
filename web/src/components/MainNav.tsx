'use client';

import { startTransition, useOptimistic, type CSSProperties } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/Icon';

type Area = 'poster' | 'admin';

interface Item {
  label: string;
  href: string;
  icon: IconName;
  /** Other sections that belong to this tab. */
  also?: string[];
}

const NAV: Record<Area, { label: string; items: Item[] }> = {
  poster: {
    label: 'Main',
    items: [
      { label: 'My jobs', href: '/jobs', icon: 'jobs', also: ['/agreements'] },
      { label: 'Post a job', href: '/jobs/new', icon: 'add' },
      { label: 'Profile', href: '/profile', icon: 'person' },
    ],
  },
  admin: {
    label: 'Admin',
    items: [
      { label: 'ID queue', href: '/admin/verifications', icon: 'id' },
      { label: 'Reports', href: '/admin/reports', icon: 'report' },
    ],
  },
};

/** Which tab a page belongs to, or -1. The longest match wins: /jobs/new is not "My jobs". */
export function activeSlot(area: Area, pathname: string): number {
  let slot = -1;
  let length = 0;
  NAV[area].items.forEach((item, i) => {
    for (const path of [item.href, ...(item.also ?? [])]) {
      const matches = pathname === path || pathname.startsWith(`${path}/`);
      if (matches && path.length > length) {
        slot = i;
        length = path.length;
      }
    }
  });
  return slot;
}

/**
 * The floating pill: fixed over the bottom of the page on phones, in the header
 * from 640px (globals.css, `.main-nav`).
 *
 * The capsule moves on the tap, before the server answers. `useOptimistic`
 * holds it there only for as long as that navigation is running, then it goes
 * back to following the address. So fast taps, Back and a navigation that ends
 * somewhere else all leave it on the page that is really showing.
 */
export function MainNav({ area }: { area: Area }) {
  const { label, items } = NAV[area];
  const router = useRouter();
  const current = activeSlot(area, usePathname());
  const [slot, moveTo] = useOptimistic(current);

  return (
    <nav
      aria-label={label}
      className="main-nav"
      style={{ '--slots': items.length, '--slot': Math.max(slot, 0) } as CSSProperties}
    >
      <div className="main-nav-track">
        <ul className="main-nav-row">
          {items.map((item, i) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={i === current ? 'page' : undefined}
                className="main-nav-slot"
                onNavigate={(e) => {
                  // Pushed here so that the capsule and the page share one transition.
                  e.preventDefault();
                  startTransition(() => {
                    moveTo(i);
                    router.push(item.href);
                  });
                }}
              >
                <Slot item={item} />
              </Link>
            </li>
          ))}
        </ul>
        {slot >= 0 ? (
          <div aria-hidden="true" className="main-nav-capsule">
            <div className="main-nav-row">
              {items.map((item) => (
                <span key={item.href} className="main-nav-slot">
                  <Slot item={item} />
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </nav>
  );
}

function Slot({ item }: { item: Item }) {
  return (
    <>
      <Icon name={item.icon} size={18} strokeWidth={2} />
      <span>{item.label}</span>
    </>
  );
}
