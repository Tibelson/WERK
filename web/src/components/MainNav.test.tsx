import { startTransition, type ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

const nav = vi.hoisted(() => ({
  pathname: '/jobs',
  push: vi.fn<(href: string) => void>(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

// The App Router's Link calls onNavigate only for a plain click it handles.
vi.mock('next/link', () => ({
  default: ({
    onNavigate,
    href,
    ...rest
  }: ComponentProps<'a'> & { href: string; onNavigate?: (e: { preventDefault(): void }) => void }) => (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        const modified = e.metaKey || e.ctrlKey;
        e.preventDefault();
        if (!modified) onNavigate?.({ preventDefault() {} });
      }}
    />
  ),
}));

const { MainNav, activeSlot } = await import('./MainNav');

/** The slot the ink capsule is over, or null when there is no capsule. */
function capsuleSlot(): number | null {
  const root = screen.getByRole('navigation');
  if (!root.querySelector('.main-nav-capsule')) return null;
  return Number(root.style.getPropertyValue('--slot'));
}

const link = (name: string) => screen.getByRole('link', { name });

beforeEach(() => {
  nav.pathname = '/jobs';
  nav.push.mockReset();
});

describe('activeSlot', () => {
  it.each([
    ['/jobs', 0],
    ['/jobs/0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33', 0],
    ['/agreements/0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33', 0],
    ['/jobs/new', 1],
    ['/profile', 2],
    ['/profile/delete', 2],
    ['/jobsearch', -1],
    ['/somewhere-else', -1],
  ])('poster: %s is slot %i', (path, slot) => {
    expect(activeSlot('poster', path)).toBe(slot);
  });

  it.each([
    ['/admin/verifications', 0],
    ['/admin/reports', 1],
    ['/admin', -1],
  ])('admin: %s is slot %i', (path, slot) => {
    expect(activeSlot('admin', path)).toBe(slot);
  });
});

describe('MainNav', () => {
  it('names each area and offers its pages', () => {
    const { unmount } = render(<MainNav area="poster" />);
    const main = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(main.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['My jobs', '/jobs'],
      ['Post a job', '/jobs/new'],
      ['Profile', '/profile'],
    ]);
    unmount();

    nav.pathname = '/admin/reports';
    render(<MainNav area="admin" />);
    const admin = within(screen.getByRole('navigation', { name: 'Admin' }));
    expect(admin.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['ID queue', '/admin/verifications'],
      ['Reports', '/admin/reports'],
    ]);
  });

  it.each([
    ['/jobs', 'My jobs', 0],
    ['/jobs/new', 'Post a job', 1],
    ['/jobs/abc', 'My jobs', 0],
    ['/agreements/abc', 'My jobs', 0],
    ['/profile/delete', 'Profile', 2],
  ])('on %s only "%s" is current, and the capsule is under it', (path, name, slot) => {
    nav.pathname = path;
    render(<MainNav area="poster" />);
    const current = screen.getAllByRole('link').filter((a) => a.hasAttribute('aria-current'));
    expect(current).toEqual([link(name)]);
    expect(current[0]).toHaveAttribute('aria-current', 'page');
    expect(capsuleSlot()).toBe(slot);
  });

  it('marks nothing on a page that belongs to no tab', () => {
    nav.pathname = '/somewhere-else';
    render(<MainNav area="poster" />);
    for (const a of screen.getAllByRole('link')) expect(a).not.toHaveAttribute('aria-current');
    expect(capsuleSlot()).toBeNull();
  });

  it('leaves a modified click to the browser', () => {
    render(<MainNav area="poster" />);
    fireEvent.click(link('Profile'), { metaKey: true });
    expect(nav.push).not.toHaveBeenCalled();
    expect(capsuleSlot()).toBe(0);
  });

  describe('while the server has not answered', () => {
    /** Navigations wait here, inside their transition, like the real router's. */
    let answers: (() => void)[] = [];

    beforeEach(() => {
      answers = [];
    });

    async function tap(name: string, arrive: (href: string) => void) {
      nav.push.mockImplementation((href) => {
        startTransition(async () => {
          await new Promise<void>((resolve) => answers.push(resolve));
          startTransition(() => arrive(href));
        });
      });
      await act(async () => {
        fireEvent.click(link(name));
      });
    }

    /** Renders the bar, and returns what the router does when a page arrives. */
    function renderNav() {
      const view = render(<MainNav area="poster" />);
      return (href: string) => {
        nav.pathname = href;
        view.rerender(<MainNav area="poster" />);
      };
    }

    it('moves the capsule at once, and the current page only when it arrives', async () => {
      const arrive = renderNav();

      await tap('Profile', arrive);
      expect(nav.push).toHaveBeenCalledExactlyOnceWith('/profile');
      expect(capsuleSlot()).toBe(2);
      expect(link('My jobs')).toHaveAttribute('aria-current', 'page');
      expect(link('Profile')).not.toHaveAttribute('aria-current');

      await act(async () => answers.forEach((go) => go()));
      expect(capsuleSlot()).toBe(2);
      expect(link('Profile')).toHaveAttribute('aria-current', 'page');
    });

    it('ends on the last tab tapped, however fast', async () => {
      const arrive = renderNav();

      await tap('Profile', arrive);
      await tap('Post a job', arrive);
      expect(capsuleSlot()).toBe(1);
      await tap('My jobs', arrive);
      expect(capsuleSlot()).toBe(0);

      // Every answer lands, in order.
      await act(async () => answers.forEach((go) => go()));
      expect(capsuleSlot()).toBe(0);
      expect(link('My jobs')).toHaveAttribute('aria-current', 'page');
    });

    it('goes back to the real page when a navigation comes to nothing', async () => {
      renderNav();
      await tap('Profile', () => undefined);
      expect(capsuleSlot()).toBe(2);

      await act(async () => answers.forEach((go) => go()));
      expect(capsuleSlot()).toBe(0);
      expect(link('My jobs')).toHaveAttribute('aria-current', 'page');
    });
  });
});
