import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname),
      // "server-only" solo tiene sentido dentro de Next.
      'server-only': path.resolve(import.meta.dirname, 'tests/vacio.ts'),
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
