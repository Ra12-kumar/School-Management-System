// Optional local PostgreSQL for development without a cloud database. No Docker needed.
// Uses the host, port and passwords from DIRECT_URL, which must point at localhost.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import EmbeddedPostgres from 'embedded-postgres';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

const url = new URL(process.env.DIRECT_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
  throw new Error('db:local is only for a localhost DIRECT_URL. Your .env points at a remote database.');
}

const databaseDir = fileURLToPath(new URL('../.pgdata', import.meta.url));
const pg = new EmbeddedPostgres({
  databaseDir,
  user: url.username,
  password: decodeURIComponent(url.password),
  port: Number(url.port),
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // No separate I/O processes: on Windows one can outlive the server and keep the port.
    postgresFlags: ['-c', 'io_method=sync'],
});

const fresh = !existsSync(`${databaseDir}/PG_VERSION`);
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase(url.pathname.slice(1));
console.log(`PostgreSQL listening on port ${url.port}. Press Ctrl+C to stop.`);

process.on('SIGINT', async () => {
  await pg.stop();
  process.exit(0);
});
