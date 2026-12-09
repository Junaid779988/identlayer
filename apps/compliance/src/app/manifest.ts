/**
 * The web app manifest: the name, the ink app icon (docs/brand/BRAND.md, "App
 * icon") and white paper behind it. Opening identlayer from a home screen goes
 * to the workspace sign-in, not to the marketing site.
 */
import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'identlayer',
    short_name: 'identlayer',
    id: '/',
    start_url: '/sign-in',
    scope: '/',
    display: 'standalone',
    lang: 'en',
    dir: 'ltr',
    background_color: '#ffffff',
    theme_color: '#15203a',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
