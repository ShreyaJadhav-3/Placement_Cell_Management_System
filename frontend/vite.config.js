import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development /api is proxied to the Express server, so the browser
// never needs a hard-coded http://localhost:5000 (the bug in v1).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_PROXY_TARGET || 'http://localhost:5000', changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 1200 },
});
