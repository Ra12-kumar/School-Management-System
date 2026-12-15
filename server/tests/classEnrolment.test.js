// Class teachers admit students into their own class only; private details stay private.
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupAcademics } from './fixtures.js';
import { api, createMember, createSchool, PASSWORD, tokenFromLink } from './helpers.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]);

let school;
let other;
let meena;
let ravi;
let subjectOnly;

const grant = (s, userId, keys) => api('patch', `/users/${userId}`, s.token).send({ roleIds: keys.map((k) => s.role[k]) }).expect(200);

async function teacher(s, name, assignment, roles = ['teacher', 'class_teacher']) {
  const email = `${name.toLowerCase()}@class.test`;
  const made = (await api('post', '/teachers', s.token).send({ fullName: `${name} Teacher`, email, createAccount: true }).expect(201)).body;
  await api('post', '/auth/set-password').send({ token: tokenFromLink(made.activation.url), password: PASSWORD }).expect(204);
  const login = await api('post', '/auth/login').send({ schoolCode: s.code, email, password: PASSWORD }).expect(200);
  if (assignment) await api('post', '/assignments', s.token).send({ teacherId: made.id, academicYearId: s.year.id, ...assignment }).expect(201);
  await grant(s, made.userId, roles);
  return { id: made.id, userId: made.userId, token: login.body.accessToken };
}

const form = (name, sectionId, extra = {}) => ({
  sectionId, fullName: name, fatherName: 'Rakesh Kumar', motherName: 'Sita Devi', dateOfBirth: '2011-03-14', gender: 'FEMALE',
  mobile: '9811111111', email: 'kid@example.test', parentPhone: '98765 00001', address: '12 Lake Road, Pune', admissionDate: '2026-04-06',
  previousSchool: 'Little Flower', ...extra,
});
const enrol = (who, body) => api('post', '/class-enrolment/students', who.token).send(body);

beforeAll(async () => {
  school = await setupAcademics(await createSchool('class'));
  other = await setupAcademics(await createSchool('class-other'));
  meena = await teacher(school, 'Meena', { sectionId: school.sectionA.id, isClassTeacher: true });
  ravi = await teacher(school, 'Ravi', { sectionId: school.sectionB.id, isClassTeacher: true });
  subjectOnly = await teacher(school, 'Sunil', { sectionId: school.sectionA.id, subjectId: school.maths.id }, ['teacher']);
});
afterAll(() => owner.$disconnect());

describe('class teacher enrolment', () => {
  const number = '234567890124'; // Made up.
  let anu;

  it('tells each teacher only their own class', async () => {
    const classes = async (who) => (await api('get', '/class-enrolment/classes', who.token).expect(200)).body.items.map((c) => c.id);
    expect(await classes(meena)).toEqual([school.sectionA.id]);
    expect(await classes(ravi)).toEqual([school.sectionB.id]);
    expect(await classes(subjectOnly)).toEqual([]);
  });

  it('creates the student, IDs, profile, admission record and class placement', async () => {
    const res = await enrol(meena, form('Anu Kumar', school.sectionA.id, { aadhaar: number.replace(/(\d{4})(?=\d)/g, '$1 '), aadhaarConsent: true })).expect(201);
    anu = res.body;
    expect(anu).toMatchObject({ studentCode: expect.stringMatching(/^STU-/), admissionNo: expect.stringMatching(/^ADM-/), className: 'Class 10 A' });

    const mine = (await api('get', '/students', meena.token).expect(200)).body.items;
    expect(mine.map((s) => s.id)).toEqual([anu.id]);
    expect((await api('get', '/students', ravi.token).expect(200)).body.total).toBe(0);
    const admissions = (await api('get', '/admissions?status=ENROLLED', school.token).expect(200)).body.items;
    expect(admissions.map((a) => a.studentName)).toContain('Anu Kumar');
    const profile = (await api('get', `/students/${anu.id}`, school.token).expect(200)).body;
    expect(profile.enrollments[0]).toMatchObject({ sectionId: school.sectionA.id, status: 'ENROLLED' });
    expect(profile.studentGuardians.map((g) => g.fullName).sort()).toEqual(['Rakesh Kumar', 'Sita Devi']);
  });

  it('keeps the Aadhaar number encrypted and only ever shows it masked', async () => {
    const stored = await owner.studentIdentity.findFirst({ where: { studentId: anu.id } });
    expect(JSON.stringify(stored)).not.toContain(number);
    expect(stored.consentAt).toBeTruthy();
    for (const who of [school, meena]) {
      const details = (await api('get', `/class-enrolment/students/${anu.id}/details`, who.token).expect(200)).body;
      expect(details).toMatchObject({ allowed: true, aadhaar: `XXXX XXXX ${number.slice(-4)}`, mobile: '9811111111', classTeacher: 'Meena Teacher' });
    }
    // Nothing that existed before returns any of it.
    for (const path of [`/students/${anu.id}`, '/students', '/admissions']) {
      const text = JSON.stringify((await api('get', path, school.token).expect(200)).body);
      expect(text).not.toContain(number);
      expect(text).not.toMatch(/aadhaar/i);
    }
    const log = (await api('get', '/audit-logs?pageSize=100', school.token).expect(200)).body;
    expect(JSON.stringify(log)).not.toContain(number);
  });

  it('refuses another class, teachers without a class, and admin only actions', async () => {
    await enrol(meena, form('Bina Das', school.sectionB.id)).expect(403);
    await enrol(subjectOnly, form('Bina Das', school.sectionA.id)).expect(403);
    await enrol(school, form('Bina Das', school.sectionA.id)).expect(403);
    await enrol(meena, form('Bina Das', other.sectionA.id)).expect(403);
    await api('get', '/admissions', meena.token).expect(403);
    await api('post', '/academics/sections', meena.token).send({ classId: school.class10.id, name: 'C' }).expect(403);
    await api('patch', `/students/${anu.id}`, meena.token).send({ fullName: 'Changed' }).expect(403);
    const staff = await createMember(school, [school.role.staff]);
    await enrol(staff, form('Bina Das', school.sectionA.id)).expect(403);
    await api('post', '/class-enrolment/students').send(form('Bina Das', school.sectionA.id)).expect(401);
  });

  it('needs both the Class Teacher role and a class assignment', async () => {
    const section = (await api('post', '/academics/sections', school.token).send({ classId: school.class10.id, name: 'C' }).expect(201)).body;
    const noRole = await teacher(school, 'Norole', { sectionId: section.id, isClassTeacher: true }, ['teacher']);
    const noClass = await teacher(school, 'Noclass', null);
    for (const who of [noRole, noClass]) {
      expect((await api('get', '/class-enrolment/classes', who.token).expect(200)).body.items).toEqual([]);
      await enrol(who, form('Hari Om', section.id)).expect(403);
    }
    await grant(school, noRole.userId, ['teacher', 'class_teacher']);
    await enrol(noRole, form('Hari Om', section.id)).expect(201);
  });

  it('gives existing schools the role, and current class teachers keep it', async () => {
    const holders = () => owner.userRole.findMany({ where: { schoolId: school.schoolId, role: { key: 'class_teacher' } }, select: { userId: true } });
    const mine = { schoolId: school.schoolId, role: { key: 'class_teacher' } };
    // As the school was before the role existed.
    await owner.userRole.deleteMany({ where: mine });
    await owner.role.deleteMany({ where: { schoolId: school.schoolId, key: 'class_teacher' } });
    const sql = readFileSync(new URL('../prisma/migrations/00000000000010_class_teacher_role/migration.sql', import.meta.url), 'utf8');
    for (const statement of sql.split(';').filter((s) => s.trim())) await owner.$executeRawUnsafe(statement);
    const ids = (await holders()).map((h) => h.userId);
    expect(ids).toContain(meena.userId);
    expect(ids).toContain(ravi.userId);
    expect(ids).not.toContain(subjectOnly.userId);
  });

  it('keeps another class teacher and a subject teacher out of the private details', async () => {
    await api('get', `/class-enrolment/students/${anu.id}/details`, ravi.token).expect(404);
    expect((await api('get', `/class-enrolment/students/${anu.id}/details`, subjectOnly.token).expect(200)).body).toEqual({ allowed: false });
    await api('get', `/class-enrolment/students/${anu.id}/details`, other.token).expect(404);
  });

  it('prevents duplicate registrations, including a double submission', async () => {
    await enrol(meena, form('anu kumar', school.sectionA.id)).expect(409);
    await enrol(ravi, form('Different Name', school.sectionB.id, { aadhaar: number, aadhaarConsent: true })).expect(409);
    const both = await Promise.all([1, 2].map(() => enrol(meena, form('Divya Nair', school.sectionA.id))));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('validates what is typed', async () => {
    const bad = async (extra, field) => {
      const res = await enrol(meena, form('Esha Rao', school.sectionA.id, extra)).expect(422);
      expect(Object.keys(res.body.error.details)).toContain(field);
    };
    await bad({ parentPhone: 'abc' }, 'parentPhone');
    await bad({ mobile: '12' }, 'mobile');
    await bad({ email: 'not-an-email' }, 'email');
    await bad({ address: '' }, 'address');
    await bad({ dateOfBirth: '2999-01-01' }, 'dateOfBirth');
  });

  it('takes the Aadhaar field as typed, and records consent only when ticked', async () => {
    const id = (await enrol(meena, form('Isha Jain', school.sectionA.id, { aadhaar: '12345' })).expect(201)).body.id;
    const stored = await owner.studentIdentity.findFirst({ where: { studentId: id } });
    expect(stored).toMatchObject({ aadhaarLast4: '2345', consentAt: null, consentBy: null });
  });

  it('lets the class teacher and Admin add and see the photograph', async () => {
    const put = (who) => api('put', `/class-enrolment/students/${anu.id}/photo`, who.token).set('Content-Type', 'image/jpeg').set('X-File-Name', 'a.jpg').send(JPEG);
    await put(ravi).expect(404);
    await put(subjectOnly).expect(403);
    await put(meena).expect(204);
    await api('get', `/class-enrolment/students/${anu.id}/photo`, meena.token).expect(200);
    await api('get', `/class-enrolment/students/${anu.id}/photo`, subjectOnly.token).expect(404);
    const profile = (await api('get', `/students/${anu.id}`, school.token).expect(200)).body;
    expect(profile.documents.map((d) => d.kind)).toContain('Photograph');
  });

  it('respects the section capacity and leaves nothing behind when it fails', async () => {
    await api('patch', `/academics/sections/${school.sectionB.id}`, school.token).send({ capacity: 1 }).expect(200);
    await enrol(ravi, form('Farah Ali', school.sectionB.id)).expect(201);
    const before = (await api('get', '/admissions', school.token)).body.total;
    await enrol(ravi, form('Gita Sen', school.sectionB.id)).expect(409);
    expect((await api('get', '/admissions', school.token)).body.total).toBe(before);
  });
});
