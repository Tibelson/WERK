import { BrandLockup } from '@/components/Brand';

export const dynamic = 'force-static';
export const metadata = { title: 'Offline — WERK' };

/**
 * Served by the service worker when a page cannot load because the device is
 * offline. Static and public: it holds no user data, so it is safe to cache.
 */
export default function OfflinePage() {
  return (
    <main id="main" className="mx-auto max-w-sm px-4 py-6 sm:py-12">
      <BrandLockup as="p" />
      <h1 className="display mt-6 text-2xl">You&rsquo;re offline.</h1>
      <div className="card mt-4 p-4 text-sm">
        <p className="font-semibold text-ink">Your draft is saved on this device.</p>
        <p className="mt-1.5 text-muted">
          When you are back online, open <strong className="text-ink">Post a job</strong> and it
          will be there. Nothing was posted yet.
        </p>
      </div>
      {/* A full page load on purpose: a client-side navigation would only fetch
          data, and the service worker needs a real navigation to try again. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/jobs/new" className="btn-primary mt-5 min-h-[52px] sm:w-full">
        Try again
      </a>
    </main>
  );
}
