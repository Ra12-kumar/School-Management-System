// Readiness checks: scheduled jobs, caching, headers, and sweeps across the whole API and schema.
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { withTenant } from '../src/db/index.js';
import { JOBS } from '../src/jobs/definitions.js';
import { MAX_ATTEMPTS, runForAllSchools, runJob } from '../src/jobs/runner.js';
import { api as apiRouter } from '../src/routes/index.js';
import { addDays, isoDate, today } from '../src/utils/dates.js';
import { api, createSchool } from './helpers.js';
import { admit, setupAcademics } from './fixtures.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
let school;
let other;
let anu;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('prod'));
  other = await setupAcademics(await createSchool('prod-other'));
  anu = await admit(school, 'Anu', school.sectionA.id);
  await api('post', `/fees/students/${anu}/charges`, school.token).send({ title: 'Term', amount: '500', dueDate: isoDate(addDays(today(), -20)) }).expect(201);
});
afterAll(() => owner.$disconnect());

const runs = (schoolId) => withTenant(schoolId, (tx) => tx.jobRun.findMany({ where: { schoolId } }));

describe('scheduled jobs', () => {
  it('runs a job once per period even when several workers try together', async () => {
    const attempts = await Promise.all([1, 2, 3, 4].map(() => runJob(school.schoolId, 'fee_reminders', 'once')));
    expect(attempts.filter((a) => !a.skipped)).toEqual([{ result: { queued: expect.any(Number) } }]);
    expect((await runJob(school.schoolId, 'fee_reminders', 'once')).skipped).toBe(true);
    const reminders = await withTenant(school.schoolId, (tx) => tx.notification.findMany({ where: { templateKey: 'fee_reminder' } }));
    expect(new Set(reminders.map((r) => r.dedupeKey)).size).toBe(reminders.length);
  });

  it('records a failure, undoes its work and stops after three attempts', async () => {
    const run = vi.spyOn(JOBS.cleanup, 'run').mockImplementation(async (tx, schoolId) => {
      await tx.academicYear.updateMany({ where: { schoolId }, data: { isCurrent: false } });
      throw new Error('disk full');
    });
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) expect((await runJob(school.schoolId, 'cleanup', 'broken')).failed).toBe(true);
    expect((await runJob(school.schoolId, 'cleanup', 'broken')).skipped).toBe(true);
    expect((await runs(school.schoolId)).find((r) => r.runKey === 'broken')).toMatchObject({ status: 'FAILED', attempts: MAX_ATTEMPTS, error: 'disk full' });
    expect(await withTenant(school.schoolId, (tx) => tx.academicYear.count({ where: { isCurrent: true } }))).toBe(1);
    run.mockRestore();
  });

  it('runs every job for every school without error', async () => {
    for (const name of Object.keys(JOBS)) await runForAllSchools(name, (schoolId, job, key, now) => runJob(schoolId, job, `all/${key}`, now));
    for (const s of [school, other]) {
      const rows = (await runs(s.schoolId)).filter((r) => r.runKey.startsWith('all/'));
      expect(rows.map((r) => r.job).sort()).toEqual(Object.keys(JOBS).sort());
      expect(rows.filter((r) => r.status !== 'SUCCEEDED')).toEqual([]);
    }
  });

  it('shows each school its own history and limits who may run jobs', async () => {
    const mine = (await api('get', '/jobs?pageSize=100', school.token).expect(200)).body;
    expect(mine.items.every((r) => r.schoolId === school.schoolId)).toBe(true);
    expect((await api('post', '/jobs/cleanup/run', school.token).expect(200)).body.result).toBeDefined();
    await api('post', '/jobs/nonsense/run', school.token).expect(422);
  });
});

describe('cached reference lists', () => {
  const names = async (token) => (await api('get', '/academics/subjects', token).expect(200)).body.items.map((s) => s.name);

  it('answers repeat reads from the cache until something is written', async () => {
    const before = await names(school.token);
    // Changed behind the API's back, so nothing tells the cache.
    await owner.subject.updateMany({ where: { schoolId: school.schoolId, code: 'MAT' }, data: { name: 'Maths renamed' } });
    expect(await names(school.token)).toEqual(before);
    await api('post', '/academics/subjects', school.token).send({ code: 'ART', name: 'Art' }).expect(201);
    expect(await names(school.token)).toContain('Maths renamed');
  });

  it('shows a change at once and never serves another school', async () => {
    expect(await names(school.token)).not.toContain('Science');
    await api('post', '/academics/subjects', school.token).send({ code: 'SCI', name: 'Science' }).expect(201);
    expect(await names(school.token)).toContain('Science');
    expect(await names(other.token)).not.toContain('Science');
  });
});

// Every mounted route, read from the router itself so that a new one cannot be left out.
function routes(router, prefix = '') {
  const found = [];
  for (const layer of router.stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) found.push({ method, path: prefix + layer.route.path });
    } else if (layer.handle?.stack) {
      found.push(...routes(layer.handle, prefix + mountOf(layer)));
    }
  }
  return found;
}
const MOUNTS = ['/auth', '/school', '/users', '/roles', '/audit-logs', '/locations', '/academics', '/teachers', '/staff', '/assignments', '/admissions', '/students', '/documents', '/parents', '/fees', '/payroll', '/attendance', '/timetables', '/exams', '/seating', '/homework', '/performance', '/notifications', '/events', '/gallery', '/analytics', '/jobs', '/portal', '/years', '/classes', '/sections', '/subjects', '/class-subjects', '/periods', '/campuses', '/classrooms', '/class-enrolment', '/broadcast'];
const mountOf = (layer) => MOUNTS.find((m) => layer.matchers?.some((match) => match(`${m}/x`))) ?? '';

const OPEN = new Set(['post /auth/register-school', 'post /auth/login', 'post /auth/refresh', 'post /auth/logout', 'post /auth/forgot-password', 'post /auth/set-password']);

describe('sweeps', () => {
  it('refuses every route without a signed in user, apart from the few that sign people in', async () => {
    const all = routes(apiRouter).filter((r) => !OPEN.has(`${r.method} ${r.path}`));
    expect(all.length).toBeGreaterThan(150);
    const answered = [];
    for (const { method, path } of all) {
      const url = path.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000').replace(/\/$/, '') || '/';
      const res = await api(method, url);
      if (res.status !== 401) answered.push(`${method} ${url} ${res.status}`);
    }
    expect(answered).toEqual([]);
  });

  it('has row level security and a tenant policy on every tenant table', async () => {
    const rows = await owner.$queryRaw`
      SELECT c.table_name::text AS name, pc.relrowsecurity AS secured,
             EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = c.table_name AND p.schemaname = 'public') AS policy
      FROM information_schema.columns c
      JOIN information_schema.tables t USING (table_schema, table_name)
      JOIN pg_class pc ON pc.oid = format('public.%I', c.table_name)::regclass
      WHERE c.table_schema = 'public' AND c.column_name = 'school_id' AND t.table_type = 'BASE TABLE'`;
    expect(rows.length).toBeGreaterThan(55);
    expect(rows.filter((r) => !r.secured || !r.policy)).toEqual([]);
  });

  it('sends protective headers and gives nothing away on health checks or unknown paths', async () => {
    const res = await request(app).get('/health/ready').expect(200);
    expect(res.body).toEqual({ status: 'ready', checks: { database: 'up' } });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    const missing = await request(app).get('/api/v1/nope').expect(404);
    expect(JSON.stringify(missing.body)).not.toMatch(/prisma|stack|node_modules/i);
    const cors = await request(app).options('/api/v1/students').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(cors.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });
});
