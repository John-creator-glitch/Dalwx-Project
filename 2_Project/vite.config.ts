import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  optimizeDeps: { exclude: ['lucide-react'] },
  // Dev: browser calls /api/* and Vite forwards to the Express server (no CORS needed).
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
});
