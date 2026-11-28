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
        name: 'Client Portal',
        short_name: 'Bookings',
        description: 'Book and manage your appointments.',
        theme_color: '#006ad7',
        background_color: '#ffffff',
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
