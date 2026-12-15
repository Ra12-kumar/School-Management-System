import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  globalTeardown: './e2e/teardown.js',
  workers: 1,
  timeout: 90_000,
  // Uses a browser already on the machine. Set E2E_CHANNEL=chrome or chromium elsewhere.
  use: { baseURL: 'http://localhost:4100', channel: process.env.E2E_CHANNEL ?? 'msedge' },
  webServer: { command: 'node e2e/server.js', url: 'http://localhost:4100/health/ready', timeout: 180_000, reuseExistingServer: false },
});
