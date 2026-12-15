import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { PG, testEnv } from './testEnv.js';

export default async function setup() {
  const databaseDir = await mkdtemp(join(tmpdir(), 'school-crm-pg-'));
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: PG.user,
    password: PG.password,
    port: PG.port,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // No separate I/O processes: on Windows one can outlive the server and keep the port.
    postgresFlags: ['-c', 'io_method=sync'],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(PG.database);
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/db-setup.js', import.meta.url))], {
    env: { ...process.env, ...testEnv },
    stdio: 'inherit',
  });

  setup.databaseDir = databaseDir;

  return async () => {
    await pg.stop();
    await rm(databaseDir, { recursive: true, force: true });
  };
}
