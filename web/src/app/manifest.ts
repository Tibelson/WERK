import type { MetadataRoute } from 'next';

/** Installable WERK poster dashboard (architecture.md §8.3). Served at /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WERK',
    short_name: 'WERK',
    description: 'Post short-term work and pick workers. Ghana.',
    start_url: '/jobs',
    scope: '/',
    display: 'standalone',
    background_color: '#060708',
    theme_color: '#060708',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
