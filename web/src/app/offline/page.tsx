import { BrandLockup } from '@/components/Brand';

export const dynamic = 'force-static';
export const metadata = { title: 'Offline — WERK' };

/**
 * Served by the service worker when a page cannot load because the device is
 * offline. Static and public: it holds no user data, so it is safe to cache.
 */
export default function OfflinePage() {
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-12">
      <BrandLockup />
      <h1 className="display mt-8 text-2xl">You&rsquo;re offline.</h1>
      <p className="mt-2 text-sm text-paper">Your draft is saved on this device.</p>
      <p className="mt-2 text-sm text-muted">
        When you are back online, open <strong className="text-paper">Post a job</strong> and it
        will be there. Nothing was posted yet.
      </p>
      {/* A full page load on purpose: a client-side navigation would only fetch
          data, and the service worker needs a real navigation to try again. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/jobs/new" className="btn-primary mt-6 text-sm">
        Try again
      </a>
    </main>
  );
}
