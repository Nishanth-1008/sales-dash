import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Mounts the /api/* views API on the dev and preview servers, so one command runs everything. */
const viewsApi = () => {
  const mount = (server: any) =>
    server.middlewares.use(async (req: any, res: any, next: any) => {
      const { handleApi } = await import('./server/api.mjs');
      if (!(await handleApi(req, res))) next();
    });
  return { name: 'views-api', configureServer: mount, configurePreviewServer: mount };
};
export default defineConfig({ plugins: [react(), viewsApi()] });
