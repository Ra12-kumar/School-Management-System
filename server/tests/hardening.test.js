// Least privilege, rate limit keys, error logging, response headers and the demo data script.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { safeError } from '../src/config/logger.js';
import { setupAcademics } from './fixtures.js';
import { api, createMember, createSchool } from './helpers.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
let school;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('hard'));
});
afterAll(() => owner.$disconnect());

describe('least privilege', () => {
  const ADMIN_ONLY = [
    '/users', '/roles', '/roles/permissions', '/audit-logs', '/analytics/dashboard', '/admissions', '/teachers', '/staff', '/parents',
    '/payroll/slips', '/fees/categories', '/fees/structures', '/jobs', '/school/overview',
  ];

  it.each(['teacher', 'student', 'parent', 'staff'])('refuses the %s role everywhere that is for administrators', async (key) => {
    const member = await createMember(school, [school.role[key]]);
    for (const path of ADMIN_ONLY) {
      // The overview is open to every signed in person but must not count the school's users for them.
      if (path === '/school/overview') {
        expect((await api('get', path, member.token)).body.usersByRole ?? null, path).toBeNull();
      } else {
        expect((await api('get', path, member.token)).status, path).toBe(403);
      }
    }
  });

  it('refuses every protected path without a token', async () => {
    for (const path of [...ADMIN_ONLY, '/students', '/gallery', '/notifications', '/class-enrolment/classes']) {
      expect((await api('get', path)).status, path).toBe(401);
    }
  });

  it('refuses a photograph upload before reading it, for people without students.read', async () => {
    for (const key of ['student', 'parent', 'staff']) {
      const member = await createMember(school, [school.role[key]]);
      await api('put', `/class-enrolment/students/${randomUUID()}/photo`, member.token).expect(403);
    }
  });
});

describe('sign in rate limit', () => {
  it('counts padded and re-cased spellings of an account together', async () => {
    const email = `${randomUUID().slice(0, 8)}@example.test`;
    const attempt = (body) => api('post', '/auth/login').send({ password: 'wrong password here', ...body });
    for (let i = 0; i < 10; i += 1) await attempt({ schoolCode: school.code, email }).expect(401);
    await attempt({ schoolCode: school.code, email: `  ${email.toUpperCase()} ` }).expect(429);
    await attempt({ schoolCode: ` ${school.code}  `, email }).expect(429);
  });
});

describe('error logging', () => {
  it('leaves query arguments out of database errors', async () => {
    const secret = 'private-value-9812345670';
    const error = await owner.user.findMany({ where: { noSuchColumn: secret } }).catch((err) => err);
    // This is what was logged before.
    expect(JSON.stringify(pino.stdSerializers.err(error))).toContain(secret);
    const logged = safeError(error);
    expect(JSON.stringify(logged)).not.toContain(secret);
    expect(logged).toMatchObject({ type: 'PrismaClientValidationError', stack: expect.stringContaining('at ') });
  });

  it('keeps other errors whole', () => {
    expect(safeError(new TypeError('plain failure'))).toMatchObject({ type: 'TypeError', message: 'plain failure' });
  });
});

describe('response headers', () => {
  it('limits where fonts and styles come from, and switches off unused device features', async () => {
    const res = await api('get', '/health');
    expect(res.headers['content-security-policy']).toContain("style-src 'self' 'unsafe-inline';");
    expect(res.headers['content-security-policy']).toContain("font-src 'self' data:;");
    expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
  });
});

describe('demo data script', () => {
  const script = fileURLToPath(new URL('../scripts/demo-data.js', import.meta.url));
  const credentials = join(tmpdir(), `demo-${randomUUID()}.env`);
  const run = (...args) => execFileSync(process.execPath, [script, ...args], { env: { ...process.env, DEMO_CREDENTIALS_FILE: credentials }, encoding: 'utf8', stdio: 'pipe' });
  const snapshot = async (schoolId) => ({
    classes: await owner.schoolClass.count({ where: { schoolId } }),
    sections: await owner.section.count({ where: { schoolId } }),
    students: await owner.student.count({ where: { schoolId } }),
    teachers: await owner.teacher.count({ where: { schoolId } }),
    users: await owner.user.count({ where: { schoolId } }),
  });

  it('fills a school of its own, leaves the real one alone and can be removed', async () => {
    const before = await snapshot(school.schoolId);
    try {
      expect(run(school.code)).toContain('Class 10: ');
      const demo = await owner.school.findUnique({ where: { code: `demo-${school.code}` } });
      expect(demo.name).toMatch(/^DEMO: /);
      const counts = await snapshot(demo.id);
      expect(counts).toMatchObject({ classes: 1, sections: 2, teachers: 2 });
      expect(counts.students).toBeGreaterThan(10);
      expect(() => run(school.code)).toThrow();

      const password = /DEMO_PASSWORD=(.+)/.exec(readFileSync(credentials, 'utf8'))[1].trim();
      const signIn = async (email) =>
        (await api('post', '/auth/login').send({ schoolCode: demo.code, email, password }).expect(200)).body.accessToken;
      const admin = await signIn('admin@demo.example');
      expect((await api('get', '/students', admin).expect(200)).body.total).toBe(counts.students);
      const classTeacher = await signIn('teacher1@demo.example');
      const own = (await api('get', '/students', classTeacher).expect(200)).body.total;
      expect(own).toBeGreaterThan(0);
      expect(own).toBeLessThan(counts.students);

      expect(await snapshot(school.schoolId)).toEqual(before);
      expect(run(school.code, '--remove')).toContain('Removed');
      expect(await owner.school.count({ where: { code: demo.code } })).toBe(0);
      expect(await snapshot(school.schoolId)).toEqual(before);
    } finally {
      rmSync(credentials, { force: true });
    }
  }, 180_000);
});

describe('new passwords', () => {
  const register = (password) =>
    api('post', '/auth/register-school').send({
      school: { name: 'Weak School', code: `weak-${randomUUID().slice(0, 8)}` },
      admin: { fullName: 'Weak Admin', email: `${randomUUID().slice(0, 8)}@example.test`, password },
      acceptTerms: true,
    });

  it.each(['111111111111', 'abababababab', 'Password1234', 'password@12345', '123456789012', 'qwertyuiop12', 'welcome123456'])(
    'refuses the guessable password %s',
    async (password) => {
      const res = await register(password).set('X-Forwarded-For', `203.0.113.${Math.floor(Math.random() * 250)}`);
      expect(res.status).toBe(422);
      expect(JSON.stringify(res.body.error.details)).toContain('too easy to guess');
    },
  );
});

describe('malformed requests', () => {
  it('are refused as the sender’s mistake, without internal detail', async () => {
    const res = await api('post', '/auth/login').set('Content-Type', 'application/json; charset=klingon').send('{}');
    expect(res.status).toBe(415);
    expect(res.body.error).toEqual({ code: 'BAD_REQUEST', message: 'The request could not be read', requestId: expect.any(String) });
  });
});

describe('production secrets', () => {
  it('will not start with a placeholder encryption key, and does not print it', () => {
    const run = () =>
      execFileSync(process.execPath, ['--input-type=module', '-e', "await import('./src/config/env.js')"], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        env: { ...process.env, NODE_ENV: 'production', ENCRYPTION_KEY: '0'.repeat(64) },
        stdio: 'pipe',
      });
    expect(run).toThrow(/ENCRYPTION_KEY is too predictable/);
  });
});
