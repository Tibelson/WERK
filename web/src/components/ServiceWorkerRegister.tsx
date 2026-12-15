'use client';

import { useEffect } from 'react';

/**
 * Registers `public/sw.js` (light offline, architecture.md §8.3). Production
 * builds only: in development the static chunks change on every edit, and a
 * cache in the way would hide changes. Renders nothing.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      /* unsupported or blocked: the app works without it */
    });
  }, []);
  return null;
}
