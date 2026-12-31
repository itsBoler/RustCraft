import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'FerroIDE — Android Rust & wgpu Studio',
    short_name: 'FerroIDE',
    description:
      'Android-first Rust IDE with a live wgpu shader viewport, local compiler toolchain integration, and interactive debugging.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0d1014',
    theme_color: '#0d1014',
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
