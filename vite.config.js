import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    tailwindcss(),
  ],
  root: 'src',
  publicDir: '../public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      // Match /api/ with trailing slash to avoid catching /api.js
      '^/api/': {
        target: 'http://localhost:3131',
        changeOrigin: true,
      },
    },
  },
});
