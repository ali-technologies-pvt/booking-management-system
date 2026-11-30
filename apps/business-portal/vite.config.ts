import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Where this portal is served from. '/' locally; in one-domain production, e.g. '/admin/'.
const base = process.env.PORTAL_BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'icon-192.png',
        'icon-512.png',
        'apple-touch-icon.png',
        'maskable-512.png',
      ],
      manifest: {
        name: 'Seralia Business',
        short_name: 'Seralia',
        description: 'Run your day: bookings, clients and team in one place.',
        theme_color: '#1f5a48',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // A new release takes over at once and old files are cleared.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: `${base}index.html`,
        // Never answer the home address from the cache either: without this, Workbox maps / to
        // the cached index.html and a signed-out visitor would never see the website.
        directoryIndex: '',
        // The other portals and the API share this domain: never answer them with this app.
        // The home address goes to the network too: the gateway shows the Seralia website
        // there to visitors and this portal to signed-in businesses.
        navigateFallbackDenylist: [/^\/$/, /^\/admin(\/|$)/, /^\/b(\/|$)/, /^\/api\//],
        runtimeCaching: [],
        // Shows notifications from the notifications worker.
        importScripts: ['push-sw.js'],
      },
    }),
  ],
});
