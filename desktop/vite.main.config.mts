import { defineConfig } from 'vite';
import { DEFAULT_RXSYNC_URL } from './src/shared/config';

export default defineConfig({
  define: {
    __RXSYNC_URL__: JSON.stringify(
      process.env.RXSYNC_URL || DEFAULT_RXSYNC_URL,
    ),
  },
  build: {
    rollupOptions: {
      external: ['better-sqlite3'],
      output: {
        entryFileNames: 'main.cjs',
      },
    },
  },
});
