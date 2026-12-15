// Student sign ins made by class teachers, and what a teacher can teach.
import { beforeAll, describe, expect, it } from 'vitest';
import { setupAcademics } from './fixtures.js';
import { api, createMember, createSchool, PASSWORD, tokenFromLink } from './helpers.js';

let school;
let teacher;
let teacherId;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('login'));
  const email = 'meena@login.test';
  const made = (await api('post', '/teachers', school.token).send({ fullName: 'Meena Teacher', email, createAccount: true, specializationId: school.maths.id }).expect(201)).body;
  await api('post', '/auth/set-password').send({ token: tokenFromLink(made.activation.url), password: PASSWORD }).expect(204);
  teacher = (await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD }).expect(200)).body.accessToken;
  teacherId = made.id;
  await api('post', '/assignments', school.token).send({ teacherId, academicYearId: school.year.id, sectionId: school.sectionA.id, isClassTeacher: true }).expect(201);
  await api('patch', `/users/${made.userId}`, school.token).send({ roleIds: [school.role.teacher, school.role.class_teacher] }).expect(200);
});

const form = (fullName, extra) => ({
  sectionId: school.sectionA.id, fullName, fatherName: 'Rakesh Kumar', dateOfBirth: '2011-03-14', gender: 'FEMALE',
  parentPhone: '9876500001', address: '12 Lake Road, Pune', admissionDate: '2026-04-06', ...extra,
});
const enrol = (body) => api('post', '/class-enrolment/students', teacher).send(body);

describe('student sign in from class teacher enrolment', () => {
  it('creates an account that sees only its own record', async () => {
    const other = (await enrol(form('Other Child')).expect(201)).body;
    expect(other.activation).toBeNull();
    const res = (await enrol(form('Anu Kumar', { email: 'anu@login.test' })).expect(201)).body;
    await api('post', '/auth/set-password').send({ token: tokenFromLink(res.activation.url), password: PASSWORD }).expect(204);
    const token = (await api('post', '/auth/login').send({ schoolCode: school.code, email: 'anu@login.test', password: PASSWORD }).expect(200)).body.accessToken;

    expect((await api('get', '/auth/me', token).expect(200)).body.roles).toEqual(['student']);
    expect((await api('get', '/portal', token).expect(200)).body.student.id).toBe(res.id);
    expect((await api('get', '/students', token).expect(200)).body.items.map((s) => s.id)).toEqual([res.id]);
    await api('get', `/students/${other.id}`, token).expect(404);
    for (const path of ['', '/details']) {
      const own = path ? `/class-enrolment/students/${res.id}/details` : `/students/${res.id}`;
      await api('get', own, token).expect(200);
    }
    for (const path of [`/attendance/students/${res.id}`, `/fees/students/${res.id}`, `/exams/students/${res.id}`, `/homework?studentId=${res.id}`, '/timetables/mine']) {
      await api('get', path, token).expect(200);
    }
    await api('post', '/class-enrolment/students', token).send(form('Intruder')).expect(403);
  });

  it('enrols without a sign in, and links nothing, when the email already has an account', async () => {
    const res = (await enrol(form('Second Child', { email: school.email })).expect(201)).body;
    expect(res.activation).toBeNull();
    expect(res.loginNote).toContain('already uses this email');
    expect((await api('get', '/auth/me', school.token).expect(200)).body.roles).toEqual(['admin']);
    expect((await api('get', `/students/${res.id}`, school.token).expect(200)).body.hasAccount).toBe(false);
  });
});

describe('subjects a teacher can teach', () => {
  const list = async (query = '') => (await api('get', `/teachers${query}`, school.token).expect(200)).body.items;

  it('holds several subjects, lists the class and filters by any of them', async () => {
    expect(await list(`?specializationId=${school.english.id}`)).toHaveLength(0);
    await api('put', `/teachers/${teacherId}/subjects`, school.token).send({ subjectIds: [school.english.id] }).expect(204);
    const [row] = await list(`?specializationId=${school.english.id}`);
    expect(row.extraSubjects.map((s) => s.subject.name)).toEqual(['English']);
    expect(row.specialization.name).toBe('Mathematics');
    expect(row.teacherAssignments.map((a) => `${a.section.schoolClass.name} ${a.section.name}`)).toEqual(['Class 10 A']);
    expect(await list(`?specializationId=${school.maths.id}&search=meena`)).toHaveLength(1);
  });

  it('is changed only by staff managers, with subjects of this school', async () => {
    await api('put', `/teachers/${teacherId}/subjects`, teacher).send({ subjectIds: [] }).expect(403);
    const parent = await createMember(school, [school.role.parent]);
    await api('put', `/teachers/${teacherId}/subjects`, parent.token).send({ subjectIds: [] }).expect(403);
    const foreign = await setupAcademics(await createSchool('login-other'));
    await api('put', `/teachers/${teacherId}/subjects`, school.token).send({ subjectIds: [foreign.maths.id] }).expect(422);
    await api('put', `/teachers/${teacherId}/subjects`, foreign.token).send({ subjectIds: [] }).expect(404);
  });
});

describe('contacts for sending messages', () => {
  const read = (token, query = '') => api('get', `/broadcast/recipients${query}`, token);

  it('gives an admin every class and a class teacher only their own', async () => {
    const own = (await read(teacher).expect(200)).body.items;
    const anu = own.find((r) => r.fullName === 'Anu Kumar');
    expect(anu.parent).toEqual({ name: 'Rakesh Kumar', phone: '919876500001', email: null });
    expect(anu.student.email).toBe('anu@login.test');
    expect((await read(school.token).expect(200)).body.items.length).toBeGreaterThanOrEqual(own.length);
    await read(teacher, `?sectionId=${school.sectionB.id}`).expect(403);
  });

  it('is closed to other roles', async () => {
    for (const key of ['parent', 'student', 'teacher', 'staff']) {
      const member = await createMember(school, [school.role[key]]);
      await read(member.token).expect(403);
    }
  });
});
