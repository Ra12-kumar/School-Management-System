// Rehearses recovery on a throwaway local database: fill it, take a copy, destroy the original,
// restore, and compare every table row for row. Then start the worker against the restored data.
// This proves the application works after a restore. It does not test Neon's own recovery,
// which has to be rehearsed in the Neon console (see docs/BACKUP_RECOVERY.md).
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { PG, testEnv } from '../tests/testEnv.js';

Object.assign(process.env, testEnv);

const work = await mkdtemp(join(tmpdir(), 'school-crm-restore-'));
const original = join(work, 'original');
const backup = join(work, 'backup');
const cluster = (databaseDir) =>
  new EmbeddedPostgres({
    databaseDir, user: PG.user, password: PG.password, port: PG.port, persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'io_method=sync'], onLog: () => {},
  });

const { PrismaClient } = await import('@prisma/client');

async function fingerprint() {
  const owner = new PrismaClient({ datasourceUrl: testEnv.DIRECT_URL });
  const tables = await owner.$queryRaw`SELECT tablename::text AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`;
  const out = {};
  for (const { name } of tables) {
    const [row] = await owner.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS rows, COALESCE(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS digest FROM "${name}" t`,
    );
    out[name] = row;
  }
  await owner.$disconnect();
  return out;
}

let running;
let failed = false;
try {
  running = cluster(original);
  await running.initialise();
  await running.start();
  await running.createDatabase(PG.database);
  await new Promise((resolve, reject) => {
    spawn(process.execPath, [fileURLToPath(new URL('db-setup.js', import.meta.url))], { env: process.env, stdio: 'ignore' })
      .on('exit', (code) => (code ? reject(new Error('database setup failed')) : resolve()));
  });

  const { default: request } = await import('supertest');
  const { app } = await import('../src/app.js');
  const { prisma } = await import('../src/db/index.js');
  const { setupAcademics, admit } = await import('../tests/fixtures.js');
  const { createSchool, api, PASSWORD } = await import('../tests/helpers.js');
  const school = await setupAcademics(await createSchool('restore'));
  for (const name of ['Anu', 'Bala', 'Chetan']) {
    const id = await admit(school, name, school.sectionA.id);
    await api('post', `/fees/students/${id}/charges`, school.token).send({ title: 'Term', amount: '750.25', dueDate: '2026-04-10' }).expect(201);
  }
  const before = await fingerprint();
  await prisma.$disconnect();

  // Physical copy of a stopped cluster.
  await running.stop();
  await cp(original, backup, { recursive: true });
  await rm(original, { recursive: true, force: true });
  console.log('Backup taken and original destroyed.');

  running = cluster(backup);
  await running.start();
  const after = await fingerprint();
  const different = Object.keys(before).filter((t) => before[t].rows !== after[t]?.rows || before[t].digest !== after[t]?.digest);
  if (different.length) throw new Error(`Restored data differs in: ${different.join(', ')}`);
  const total = Object.values(after).reduce((n, t) => n + t.rows, 0);
  console.log(`Restored: ${Object.keys(after).length} tables, ${total} rows, identical to the originals.`);

  await request(app).post('/api/v1/auth/login').set('X-Requested-With', 'school-crm')
    .send({ schoolCode: school.code, email: school.email, password: PASSWORD }).expect(200);
  console.log('Sign in works against the restored database.');
  await prisma.$disconnect();

  // The real worker process, against the restored data.
  const worker = spawn(process.execPath, [fileURLToPath(new URL('../src/worker.js', import.meta.url))], { env: process.env, stdio: 'ignore' });
  const owner = new PrismaClient({ datasourceUrl: testEnv.DIRECT_URL });
  let runs = [];
  for (let i = 0; i < 40 && !(runs.length && runs.every((r) => r.status !== 'RUNNING')); i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    runs = await owner.jobRun.findMany({ orderBy: { job: 'asc' } });
  }
  await owner.$disconnect();
  worker.kill();
  await new Promise((resolve) => (worker.exitCode === null && worker.signalCode === null ? worker.once('exit', resolve) : resolve()));
  if (!runs.length || runs.some((r) => r.status !== 'SUCCEEDED')) throw new Error(`Worker catch up did not succeed: ${JSON.stringify(runs.map((r) => [r.job, r.status, r.error]))}`);
  console.log(`Worker process caught up on: ${runs.map((r) => r.job).join(', ')}.`);
} catch (error) {
  failed = true;
  console.error(`REHEARSAL FAILED: ${error.message}`);
} finally {
  await running?.stop().catch(() => {});
  await rm(work, { recursive: true, force: true }).catch(() => {});
}
process.exit(failed ? 1 : 0);
