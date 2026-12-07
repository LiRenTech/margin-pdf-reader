import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  // Override with `vite build --base=/` for a custom domain or root deployment.
  base: '/margin-pdf-reader/',
  resolve: {
    alias: {
      'basecoat-styles': fileURLToPath(
        new URL('./node_modules/basecoat-css/dist/basecoat.cdn.min.css', import.meta.url),
      ),
    },
  },
  server: { host: '127.0.0.1', port: 4173 },
  preview: { host: '127.0.0.1', port: 4173 },
  worker: { format: 'es' },
});
