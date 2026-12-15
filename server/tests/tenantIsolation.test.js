import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertRestrictedRole, prisma, withTenant } from '../src/db/index.js';
import { api, createMember, createSchool, PASSWORD } from './helpers.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
let a;
let b;
let bTeacher;
let bCustomRole;

beforeAll(async () => {
  a = await createSchool('alpha');
  b = await createSchool('bravo');
  bTeacher = await createMember(b, [b.role.teacher]);
  bCustomRole = (await api('post', '/roles', b.token).send({ name: 'Librarian', permissionKeys: ['library.manage'] })).body;
});
afterAll(() => owner.$disconnect());

describe('API: School A cannot reach School B', () => {
  it('lists only its own users', async () => {
    const res = await api('get', '/users?pageSize=100', a.token).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items.map((u) => u.id)).toEqual([a.adminId]);
  });

  it('gets 404 for a user, password link or update of the other school', async () => {
    await api('get', `/users/${bTeacher.id}`, a.token).expect(404);
    await api('patch', `/users/${bTeacher.id}`, a.token).send({ status: 'DISABLED' }).expect(404);
    await api('post', `/users/${bTeacher.id}/password-link`, a.token).expect(404);
    await api('get', `/users/${bTeacher.id}`, b.token).expect(200);
  });

  it('cannot assign, edit or delete a role of the other school', async () => {
    const created = await api('post', '/users', a.token).send({ fullName: 'Cross Role', email: 'cross@example.test', roleIds: [b.role.teacher] });
    expect(created.status).toBe(422);
    await api('patch', `/roles/${bCustomRole.id}`, a.token).send({ permissionKeys: [] }).expect(404);
    await api('delete', `/roles/${bCustomRole.id}`, a.token).expect(404);
    const roles = (await api('get', '/roles', a.token)).body.items;
    expect(roles.map((r) => r.id)).not.toContain(bCustomRole.id);
  });

  it('ignores a school id supplied by the client', async () => {
    const res = await api('get', `/school?schoolId=${b.schoolId}&school_id=${b.schoolId}`, a.token).set('X-School-Id', b.schoolId).expect(200);
    expect(res.body.id).toBe(a.schoolId);
    await api('patch', '/school', a.token).send({ id: b.schoolId, schoolId: b.schoolId, city: 'Pune' }).expect(200);
    expect((await api('get', '/school', b.token)).body.city).toBeNull();
  });

  it('shows only its own audit entries', async () => {
    const res = await api('get', '/audit-logs?pageSize=100', a.token).expect(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(new Set(res.body.items.map((l) => l.schoolId))).toEqual(new Set([a.schoolId]));
  });

  it('keeps sessions separate', async () => {
    const [bSession] = (await api('get', '/auth/sessions', b.token)).body.items;
    await api('delete', `/auth/sessions/${bSession.id}`, a.token).expect(404);
  });

  it('allows the same email in both schools but not across a school code', async () => {
    await createMember(a, [a.role.teacher], 'shared@example.test');
    await createMember(b, [b.role.teacher], 'shared@example.test');
    const res = await api('post', '/auth/login').send({ schoolCode: b.code, email: a.email, password: PASSWORD });
    const me = await api('get', '/auth/me', res.body.accessToken);
    expect(me.body.school.id).toBe(b.schoolId);
  });
});

describe('Database: isolation holds even if a query forgets its filter', () => {
  it('runs the API as a role that cannot bypass row level security', async () => {
    await expect(assertRestrictedRole()).resolves.toBeUndefined();
  });

  it('returns nothing without a tenant context', async () => {
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.school.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('filters unqualified queries to the current school', async () => {
    const rows = await withTenant(a.schoolId, (tx) => tx.user.findMany({ select: { schoolId: true } }));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.schoolId === a.schoolId)).toBe(true);
    const schools = await withTenant(a.schoolId, (tx) => tx.school.findMany());
    expect(schools.map((s) => s.id)).toEqual([a.schoolId]);
  });

  it('blocks writes into another school', async () => {
    await expect(
      withTenant(a.schoolId, (tx) => tx.user.create({ data: { schoolId: b.schoolId, email: 'intruder@example.test', fullName: 'Intruder' } })),
    ).rejects.toThrow(/row-level security/);
    const changed = await withTenant(a.schoolId, (tx) => tx.user.updateMany({ where: { id: bTeacher.id }, data: { fullName: 'Changed' } }));
    expect(changed.count).toBe(0);
    const removed = await withTenant(a.schoolId, (tx) => tx.userRole.deleteMany({ where: { userId: bTeacher.id } }));
    expect(removed.count).toBe(0);
  });

  it('rejects cross school relationships through composite foreign keys, even for the owner', async () => {
    await expect(owner.userRole.create({ data: { schoolId: a.schoolId, userId: bTeacher.id, roleId: a.role.teacher } })).rejects.toThrow(/foreign key/i);
    await expect(owner.userRole.create({ data: { schoolId: a.schoolId, userId: a.adminId, roleId: b.role.teacher } })).rejects.toThrow(/foreign key/i);
  });

  it('keeps the audit log append only', async () => {
    await expect(withTenant(a.schoolId, (tx) => tx.auditLog.deleteMany())).rejects.toThrow(/permission denied/);
    await expect(withTenant(a.schoolId, (tx) => tx.auditLog.updateMany({ data: { action: 'x' } }))).rejects.toThrow(/permission denied/);
  });
});

describe('Database: coverage of every tenant table', () => {
  it('has row level security and a school_id on every table except the global catalogue', async () => {
    const tables = await owner.$queryRaw`
      SELECT c.relname::text AS name, c.relrowsecurity AS rls,
             EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS policy,
             EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'public' AND k.table_name = c.relname AND k.column_name = 'school_id') AS tenant
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_prisma_migrations'`;
    expect(tables.length).toBeGreaterThan(9);
    for (const t of tables) {
      if (t.name === 'permissions') continue;
      expect({ name: t.name, rls: t.rls, policy: t.policy, tenant: t.tenant || t.name === 'schools' }).toEqual({ name: t.name, rls: true, policy: true, tenant: true });
    }
  });
});
