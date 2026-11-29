// Dashboard of the AI Marketing app (its own build, separate from the store / seller / admin apps).
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: path.resolve(__dirname, 'web'),
  base: '/',
  plugins: [react(), tailwindcss()],
  build: { outDir: path.resolve(__dirname, 'dist'), emptyOutDir: true },
  server: {
    port: 5183,
    proxy: { '/api': 'http://localhost:3003', '/files': 'http://localhost:3003' },
  },
});
