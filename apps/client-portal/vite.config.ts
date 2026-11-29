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
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Client Portal',
        short_name: 'Bookings',
        description: 'Book and manage your appointments.',
        theme_color: '#006ad7',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // A new release takes over at once and old files are cleared.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // API data is always fetched fresh; only the app shell is cached for offline start.
        navigateFallback: `${base}index.html`,
        runtimeCaching: [],
      },
    }),
  ],
});
