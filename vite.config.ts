import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build runs from any folder or host.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
