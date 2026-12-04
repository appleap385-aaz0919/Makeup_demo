import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: '.shared',
  server: { port: 4174, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
});
