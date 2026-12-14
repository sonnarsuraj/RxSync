import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Own (empty) PostCSS config: without it Vite walks up to the website's postcss.config.mjs,
  // which needs Tailwind, not installed for the app (the release build failed on that).
  css: { postcss: { plugins: [] } },
  root: path.resolve(__dirname, 'src/renderer'),
  build: {
    outDir: path.resolve(__dirname, '.vite/renderer/main_window'),
    emptyOutDir: true,
  },
});
