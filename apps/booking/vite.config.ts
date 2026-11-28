import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Book an appointment',
        short_name: 'Book',
        description: 'Book your next appointment in seconds.',
        theme_color: '#7c3aed',
        background_color: '#f7f6f3',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // API data is always fetched fresh; only the app shell is cached for offline start.
        navigateFallback: '/index.html',
        runtimeCaching: [],
      },
    }),
  ],
});
