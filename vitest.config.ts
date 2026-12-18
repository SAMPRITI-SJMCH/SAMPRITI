import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Cold emulator rules compilation can exceed the default five seconds.
    testTimeout: 30000,
    fileParallelism: false,
  },
});
