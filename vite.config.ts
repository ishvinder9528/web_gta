import { defineConfig } from 'vitest/config';
import { offline } from './tools/offline.ts';

export default defineConfig({
  plugins: [offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 5500 },
  // Each town test builds the whole town, so too many at once run the machine out of memory.
  // The limits only catch a hang: a laptop saving its battery takes more than twice as long.
  test: { include: ['tests/**/*.test.ts'], maxWorkers: 4, hookTimeout: 60000, testTimeout: 90000 },
});
