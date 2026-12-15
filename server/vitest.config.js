import { defineConfig } from 'vitest/config';
import { testEnv } from './tests/testEnv.js';

export default defineConfig({
  test: {
    env: testEnv,
    globalSetup: './tests/globalSetup.js',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
