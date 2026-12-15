import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Users buy data in small bundles — never ship a source map to them.
  productionBrowserSourceMaps: false,

  // No <Image> optimisation pipeline: list pages carry no images at all
  // (rules/web.md), and the few avatars on detail screens are plain <img>
  // with explicit dimensions.
  images: { unoptimized: true },

  // Next 16 removed the `eslint` build integration; linting is its own step
  // (`npm run lint`), which is where we want it.

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        // The service worker must never be served stale, or a fix to it
        // could take days to reach a poster's phone.
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
