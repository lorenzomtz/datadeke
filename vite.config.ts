import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { DEFAULT_PAGE, resolveMetadataPlaceholders } from './src/lib/pageMeta';

const DEFAULT_SITE_URL = 'http://localhost:5173';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const siteUrl = env.VITE_SITE_URL?.trim() || DEFAULT_SITE_URL;

  return {
    plugins: [
      react(),
      {
        name: 'datadeke-site-metadata',
        transformIndexHtml(html) {
          return resolveMetadataPlaceholders(html, DEFAULT_PAGE, siteUrl);
        },
      },
    ],
    server: {
      port: 5173,
      host: true,
    },
    preview: {
      port: 4173,
      host: true,
    },
    build: {
      rollupOptions: {
        input: {
          main: 'index.html',
          designSystem: 'design-system.html',
        },
      },
    },
  };
});
