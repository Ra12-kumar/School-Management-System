import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, createMember, createSchool } from './helpers.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
let school;
let teacher;
let student;
let office;
let officeRole;

beforeAll(async () => {
  school = await createSchool('rbac');
  teacher = await createMember(school, [school.role.teacher]);
  student = await createMember(school, [school.role.student]);
  officeRole = (await api('post', '/roles', school.token).send({ name: 'Office', permissionKeys: ['school.read', 'users.read', 'users.manage'] })).body;
  office = await createMember(school, [officeRole.id]);
});
afterAll(() => owner.$disconnect());

describe('role based access', () => {
  it.each([
    ['get', '/users'],
    ['get', '/roles'],
    ['get', '/audit-logs'],
    ['get', '/school/overview'],
    ['post', '/users'],
    ['post', '/roles'],
    ['patch', '/school'],
  ])('refuses teacher and student: %s %s', async (method, path) => {
    await api(method, path, teacher.token).send({}).expect(403);
    await api(method, path, student.token).send({}).expect(403);
  });

  it('never lets a non Admin hold fee structure rights', async () => {
    const res = await api('patch', `/roles/${school.role.teacher}`, school.token).send({ permissionKeys: ['fee_structures.manage'] });
    expect(res.status).toBe(403);
    const permission = await owner.permission.findUnique({ where: { key: 'fee_structures.manage' } });
    await expect(
      owner.rolePermission.create({ data: { schoolId: school.schoolId, roleId: school.role.teacher, permissionId: permission.id } }),
    ).rejects.toThrow(/admin only/);
  });

  it('protects the Admin role and built in roles', async () => {
    await api('patch', `/roles/${school.role.admin}`, school.token).send({ permissionKeys: [] }).expect(403);
    await api('delete', `/roles/${school.role.teacher}`, school.token).expect(403);
    await api('delete', `/roles/${officeRole.id}`, school.token).expect(409);
  });

  it('applies permission changes to open sessions immediately', async () => {
    await api('get', '/school', student.token).expect(200);
    await api('patch', `/roles/${school.role.student}`, school.token).send({ permissionKeys: ['self.read'] }).expect(200);
    await api('get', '/school', student.token).expect(403);
  });
});

describe('a delegated user manager cannot escalate', () => {
  const invite = (token, roleIds) =>
    api('post', '/users', token).send({ fullName: 'New Person', email: `p${Math.random().toString(36).slice(2)}@example.test`, roleIds });

  it('cannot create an Admin or grant a role with more access', async () => {
    await invite(office.token, [school.role.admin]).expect(403);
    await invite(office.token, [school.role.teacher]).expect(403);
    await invite(office.token, [officeRole.id]).expect(201);
  });

  it('cannot take over or disable an Admin', async () => {
    await api('post', `/users/${school.adminId}/password-link`, office.token).expect(403);
    await api('patch', `/users/${school.adminId}`, office.token).send({ status: 'DISABLED' }).expect(403);
  });

  it('cannot change own roles or create roles', async () => {
    await api('patch', `/users/${office.id}`, office.token).send({ roleIds: [school.role.admin] }).expect(403);
    await api('post', '/roles', office.token).send({ name: 'Mine', permissionKeys: [] }).expect(403);
  });
});

describe('administrator safety', () => {
  it('keeps one active Admin when two Admins disable each other at once', async () => {
    const s = await createSchool('twoadmins');
    const second = await createMember(s, [s.role.admin]);
    const results = await Promise.all([
      api('patch', `/users/${second.id}`, s.token).send({ status: 'DISABLED' }),
      api('patch', `/users/${s.adminId}`, second.token).send({ status: 'DISABLED' }),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const active = await owner.user.count({ where: { schoolId: s.schoolId, status: 'ACTIVE' } });
    expect(active).toBe(1);
  });

  it('ends sessions when an account is disabled', async () => {
    await api('patch', `/users/${teacher.id}`, school.token).send({ status: 'DISABLED' }).expect(200);
    await api('get', '/auth/me', teacher.token).expect(401);
    await api('post', '/auth/refresh').set('Cookie', teacher.cookie).expect(401);
  });
});
