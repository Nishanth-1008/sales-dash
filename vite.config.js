import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Mounts the SQLite views API on the dev and preview servers, so one command runs everything. */
const viewsApi = () => {
  const mount = (server) => { server.middlewares.use(async (req, res, next) => { const { handleApi } = await import('./server/api.mjs'); if (!(await handleApi(req, res))) next(); }); };
  return { name: 'views-api', configureServer: mount, configurePreviewServer: mount };
};
export default defineConfig({
  plugins: [
    react(),
    viewsApi(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}']
      },
      manifest: {
        name: 'South MT Sales Dashboard',
        short_name: 'Sales Dash',
        description: 'Dabur Modern Trade sales performance dashboard',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: []
      }
    })
  ]
});
