import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Mounts the /api/* views API on the dev and preview servers, so one command runs everything. */
const viewsApi = () => {
  const mount = (server: any) => {
    server.middlewares.use(async (req: any, res: any, next: any) => {
      const { handleApi } = await import('./server/api.mjs');
      if (!(await handleApi(req, res))) next();
    });
  };
  return { name: 'views-api', configureServer: mount, configurePreviewServer: mount };
};
export default defineConfig({
  plugins: [
    react(),
    viewsApi(),
    // P3-T4: offline shell for viewers — precache the app shell and runtime-cache
    // projected-public snapshots so a read-only viewer keeps working offline.
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,jpeg,jpg}'],
        runtimeCaching: [
          {
            urlPattern: /^\/api\/public\/.*/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'south-mt-public-api',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 },
            },
          },
        ],
      },
      manifest: {
        name: 'South MT Sales Dashboard',
        short_name: 'South MT',
        start_url: '/',
        display: 'standalone',
        theme_color: '#174c33',
        background_color: '#eef1ef',
        icons: [
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
    }),
  ],
});
