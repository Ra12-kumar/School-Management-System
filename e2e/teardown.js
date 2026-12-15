import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// Stops the throwaway database started by e2e/server.js, identified by its own pid file.
export default async function teardown() {
  const marker = new URL('.pgdir', import.meta.url);
  if (!existsSync(marker)) return;
  const dir = readFileSync(marker, 'utf8').trim();
  const pidFile = join(dir, 'postmaster.pid');
  if (existsSync(pidFile)) {
    try {
      process.kill(Number(readFileSync(pidFile, 'utf8').split('\n')[0]));
    } catch {
      /* already stopped */
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  rmSync(marker, { force: true });
}
