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
    ];
  },
};

export default nextConfig;
