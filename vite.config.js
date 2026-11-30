import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'esnext', chunkSizeWarningLimit: 5000, assetsInlineLimit: 0 }, worker: { format: 'es' } });
