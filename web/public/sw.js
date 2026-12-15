/*
 * WERK web service worker: light offline (architecture.md §8.3).
 *
 * Hand-written, no library. It caches only public, static files:
 *   - the offline page and the static files it needs (precached on install)
 *   - /_next/static/*, /icons/*, the brand mark, icon and manifest
 *     (stale-while-revalidate: served from cache, refreshed in the background)
 *
 * It never caches, and never touches:
 *   - anything on another origin, including the WERK API
 *   - page HTML or RSC payloads (they are per-user and authenticated)
 *   - /files/* (ID images and uploads), /admin/*, /auth/*, /api/*
 *   - any response marked Cache-Control: no-store or private, or not a 200
 *   - anything but GET
 *
 * A page navigation that fails because the device is offline gets the offline
 * page instead of the browser's error screen.
 *
 * Bump VERSION to drop every old cache on the next visit.
 */

const VERSION = 'v1';
const CACHE = `werk-static-${VERSION}`;
const OFFLINE_URL = '/offline';

const STATIC_FILES = [
  OFFLINE_URL,
  '/brand-mark.webp',
  '/icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/manifest.webmanifest',
];

const NEVER = [/^\/files(\/|$)/, /^\/admin(\/|$)/, /^\/auth(\/|$)/, /^\/api(\/|$)/];

function isStaticAsset(path) {
  return (
    path.startsWith('/_next/static/') ||
    path.startsWith('/icons/') ||
    path === '/brand-mark.webp' ||
    path === '/icon.png' ||
    path === '/manifest.webmanifest'
  );
}

/** True only for a plain, public, successful same-origin response. */
function cacheable(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return false;
  const cc = (response.headers.get('Cache-Control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  if (response.headers.has('Set-Cookie')) return false;
  return true;
}

async function put(request, response) {
  if (!cacheable(response)) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // The offline page is static and public. Fetch it fresh, then also the
      // CSS and scripts it links to, so it renders styled with no network.
      const offline = await fetch(OFFLINE_URL, { cache: 'reload' });
      if (offline.ok) {
        const html = await offline.clone().text();
        await cache.put(OFFLINE_URL, offline);
        const linked = [...new Set(html.match(/\/_next\/static\/[^"'\s)<>]+/g) || [])];
        await Promise.all(
          [...STATIC_FILES.filter((u) => u !== OFFLINE_URL), ...linked].map(async (url) => {
            try {
              const res = await fetch(url, { cache: 'reload' });
              if (cacheable(res)) await cache.put(url, res);
            } catch {
              /* one missing file must not block install */
            }
          }),
        );
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith('werk-') && k !== CACHE).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER.some((re) => re.test(url.pathname))) return;

  if (request.mode === 'navigate') {
    // Network only: page HTML is per-user. Offline gets the offline page.
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return (
          cached ||
          new Response("You're offline. Your draft is saved on this device.", {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      }),
    );
    return;
  }

  if (!isStaticAsset(url.pathname) || url.search.includes('_rsc')) return;

  // Stale-while-revalidate.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then(async (response) => {
          await put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const response = await network;
      return response || Response.error();
    })(),
  );
});
