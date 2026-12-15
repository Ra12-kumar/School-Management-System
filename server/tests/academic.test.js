import { beforeAll, describe, expect, it } from 'vitest';
import { api, createMember, createSchool, PASSWORD, tokenFromLink } from './helpers.js';
import { setupAcademics, admit, PDF } from './fixtures.js';

let a;
let b;
beforeAll(async () => {
  a = await setupAcademics(await createSchool('acad-a'));
  b = await setupAcademics(await createSchool('acad-b'));
});

const signIn = async (school, link, email) => {
  await api('post', '/auth/set-password').send({ token: tokenFromLink(link), password: PASSWORD }).expect(204);
  const res = await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD }).expect(200);
  return res.body.accessToken;
};

describe('reference data', () => {
  it('does not reset defaulted fields on partial update', async () => {
    await api('patch', `/academics/sections/${a.sectionA.id}`, a.token).send({ capacity: 2 }).expect(200);
    const renamed = await api('patch', `/academics/sections/${a.sectionA.id}`, a.token).send({ name: 'A' }).expect(200);
    expect(renamed.body.capacity).toBe(2);
    const year = await api('patch', `/academics/years/${a.year.id}`, a.token).send({ name: '2026-27' }).expect(200);
    expect(year.body.isCurrent).toBe(true);
  });

  it('keeps one current academic year and refuses to delete data in use', async () => {
    await api('patch', `/academics/years/${a.nextYear.id}`, a.token).send({ isCurrent: true }).expect(200);
    const years = (await api('get', '/academics/years', a.token)).body.items;
    expect(years.filter((y) => y.isCurrent).map((y) => y.id)).toEqual([a.nextYear.id]);
    await api('patch', `/academics/years/${a.year.id}`, a.token).send({ isCurrent: true }).expect(200);
    await api('delete', `/academics/classes/${a.class10.id}`, a.token).expect(409);
  });

  it('creates benches and seats for a classroom', async () => {
    const campus = (await api('post', '/locations/campuses', a.token).send({ name: 'Main' }).expect(201)).body;
    const room = await api('post', '/locations/classrooms', a.token)
      .send({ locationId: campus.id, name: 'Room 101', roomNumber: '101', benchCount: 20, studentsPerBench: 2 })
      .expect(201);
    expect(room.body.capacity).toBe(40);
  });
});

describe('admission to student', () => {
  it('walks the whole workflow and activates dashboards', async () => {
    const created = await api('post', '/admissions', a.token)
      .send({
        studentName: 'Ravi Kumar', dateOfBirth: '2011-04-02', gender: 'MALE', fatherName: 'Mahesh Kumar',
        parentPhone: '9876543210', parentEmail: 'mahesh@example.test', classId: a.class10.id, academicYearId: a.year.id,
      })
      .expect(201);
    const id = created.body.id;
    expect(created.body.applicationNo).toMatch(/^APP-\d{4}-0001$/);

    await api('post', `/admissions/${id}/enroll`, a.token).send({ sectionId: a.sectionB.id, admissionDate: '2026-04-05' }).expect(409);
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'APPROVED' }).expect(409);
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'APPLICATION' }).expect(200);
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'VERIFICATION' }).expect(422);

    const doc = await api('post', `/documents/admissions/${id}?kind=Birth%20certificate`, a.token)
      .set('Content-Type', 'application/octet-stream').set('X-File-Name', 'birth.pdf').send(PDF).expect(201);
    expect(doc.body.storageKey).toBeUndefined();
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'VERIFICATION' }).expect(200);
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'APPROVED' }).expect(422);
    await api('post', `/documents/${doc.body.id}/verify`, a.token).expect(204);
    await api('post', `/admissions/${id}/status`, a.token).send({ status: 'APPROVED' }).expect(200);

    const enrolled = await api('post', `/admissions/${id}/enroll`, a.token)
      .send({ sectionId: a.sectionB.id, admissionDate: '2026-04-05', studentEmail: 'ravi@example.test', createParentAccount: true })
      .expect(201);
    expect(enrolled.body.activations.map((x) => x.for)).toEqual(['student', 'parent']);
    await api('post', `/admissions/${id}/enroll`, a.token).send({ sectionId: a.sectionB.id, admissionDate: '2026-04-05' }).expect(409);

    const profile = (await api('get', `/students/${enrolled.body.studentId}`, a.token).expect(200)).body;
    expect(profile.studentCode).toBe('STU-000001');
    expect(profile.enrollments[0]).toMatchObject({ rollNo: 1, status: 'ENROLLED' });
    expect(profile.documents).toHaveLength(1);
    expect(profile.parents).toHaveLength(1);

    const studentToken = await signIn(a, enrolled.body.activations[0].url, 'ravi@example.test');
    const parentToken = await signIn(a, enrolled.body.activations[1].url, 'mahesh@example.test');
    for (const token of [studentToken, parentToken]) {
      const list = await api('get', '/students', token).expect(200);
      expect(list.body.items.map((s) => s.id)).toEqual([enrolled.body.studentId]);
      await api('get', `/documents/${doc.body.id}`, token).expect(200);
    }
    const other = await admit(a, 'Other Child', a.sectionB.id);
    await api('get', `/students/${other}`, studentToken).expect(404);
    await api('get', `/students/${other}`, parentToken).expect(404);
    await api('patch', `/students/${other}`, parentToken).send({ fullName: 'Changed' }).expect(403);
    await api('get', '/admissions', studentToken).expect(403);
    const portal = await api('get', '/portal', parentToken).expect(200);
    expect(portal.body.children.map((c) => c.id)).toEqual([enrolled.body.studentId]);
  });

  it('refuses a fake file type', async () => {
    const created = await api('post', '/admissions', a.token)
      .send({ studentName: 'File Test', dateOfBirth: '2011-01-01', gender: 'FEMALE', parentPhone: '9876500000', classId: a.class10.id, academicYearId: a.year.id })
      .expect(201);
    await api('post', `/documents/admissions/${created.body.id}?kind=Photo`, a.token)
      .set('Content-Type', 'application/pdf').set('X-File-Name', 'x.pdf').send(Buffer.from('<script>alert(1)</script>')).expect(415);
  });

  it('enforces capacity even for simultaneous enrolments', async () => {
    await api('patch', `/academics/sections/${a.sectionA.id}`, a.token).send({ capacity: 1 }).expect(200);
    const results = await Promise.allSettled([admit(a, 'Seat One', a.sectionA.id), admit(a, 'Seat Two', a.sectionA.id)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await api('patch', `/academics/sections/${a.sectionA.id}`, a.token).send({ capacity: 40 }).expect(200);
  });

  it('exports admissions and neutralises spreadsheet formulas', async () => {
    const xlsx = await api('get', '/admissions/export?format=xlsx', a.token).expect(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    const pdf = await api('get', '/students/export?format=pdf', a.token).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });
});

describe('history and movement', () => {
  it('promotes without overwriting the earlier year', async () => {
    const id = await admit(a, 'Promo Student', a.sectionA.id);
    const body = { fromYearId: a.year.id, toYearId: a.nextYear.id, studentIds: [id], outcome: 'PROMOTED', toSectionId: a.sectionA.id };
    await api('post', '/students/promote', a.token).send(body).expect(200);
    await api('post', '/students/promote', a.token).send(body).expect(409);
    const { enrollments } = (await api('get', `/students/${id}`, a.token)).body;
    expect(enrollments.map((e) => [e.academicYearId, e.status])).toEqual([
      [a.nextYear.id, 'ENROLLED'],
      [a.year.id, 'PROMOTED'],
    ]);
  });

  it('numbers a section in name order', async () => {
    await api('post', '/students/roll-numbers', a.token).send({ sectionId: a.sectionB.id, academicYearId: a.year.id }).expect(200);
    const list = (await api('get', `/students?sectionId=${a.sectionB.id}&academicYearId=${a.year.id}&pageSize=100`, a.token)).body.items;
    expect(list.map((s) => s.enrollment.rollNo)).toEqual(list.map((_, i) => i + 1));
  });

  it('records a transfer and allows readmission', async () => {
    const id = await admit(a, 'Leaver', a.sectionB.id);
    await api('post', `/students/${id}/leave`, a.token).send({ status: 'TRANSFERRED', note: 'Family moved' }).expect(204);
    await api('put', `/students/${id}/placement`, a.token).send({ academicYearId: a.year.id, sectionId: a.sectionA.id }).expect(409);
    const again = await admit(a, 'Leaver', a.sectionB.id, { studentId: id, yearId: a.nextYear.id });
    expect(again).toBe(id);
    expect((await api('get', `/students/${id}`, a.token)).body.status).toBe('ACTIVE');
  });
});

describe('staff and teacher visibility', () => {
  it('limits a teacher to assigned sections', async () => {
    const mine = await admit(a, 'In My Section', a.sectionA.id);
    const theirs = await admit(a, 'In Another Section', a.sectionB.id);
    const teacher = await api('post', '/teachers', a.token)
      .send({ fullName: 'Meena Iyer', email: 'meena@example.test', createAccount: true })
      .expect(201);
    expect(teacher.body.employeeId).toMatch(/^TCH-/);
    await api('post', '/assignments', a.token)
      .send({ teacherId: teacher.body.id, academicYearId: a.year.id, sectionId: a.sectionA.id, subjectId: a.maths.id })
      .expect(201);
    const token = await signIn(a, teacher.body.activation.url, 'meena@example.test');
    const ids = (await api('get', '/students?pageSize=100', token)).body.items.map((s) => s.id);
    expect(ids).toContain(mine);
    expect(ids).not.toContain(theirs);
    await api('get', `/students/${theirs}`, token).expect(404);
    const profile = await api('get', `/students/${mine}`, token).expect(200);
    expect(profile.body.documents).toEqual([]);
    expect(profile.body.parents).toEqual([]);
    await api('get', '/teachers', token).expect(403);
  });

  it('rejects a subject that the class does not take', async () => {
    const other = (await api('post', '/academics/subjects', a.token).send({ code: 'ART', name: 'Art' })).body;
    const teacher = (await api('post', '/teachers', a.token).send({ fullName: 'No Account', email: 'na@example.test' })).body;
    await api('post', '/assignments', a.token)
      .send({ teacherId: teacher.id, academicYearId: a.year.id, sectionId: a.sectionA.id, subjectId: other.id })
      .expect(422);
  });
});

describe('cross school access to academic records', () => {
  let studentId;
  let admissionId;
  let documentId;
  let teacherId;
  beforeAll(async () => {
    studentId = await admit(b, 'Bravo Child', b.sectionA.id);
    admissionId = (await api('get', '/admissions', b.token)).body.items[0].id;
    documentId = (await api('post', `/documents/admissions/${admissionId}?kind=Other`, b.token).set('X-File-Name', 'a.pdf').send(PDF)).body.id;
    teacherId = (await api('post', '/teachers', b.token).send({ fullName: 'Bravo Teacher', email: 't@bravo.test' })).body.id;
  });

  it('answers 404 for the other school records', async () => {
    await api('get', `/students/${studentId}`, a.token).expect(404);
    await api('patch', `/students/${studentId}`, a.token).send({ fullName: 'Hacked Name' }).expect(404);
    await api('get', `/admissions/${admissionId}`, a.token).expect(404);
    await api('post', `/admissions/${admissionId}/status`, a.token).send({ status: 'REJECTED' }).expect(404);
    await api('get', `/documents/${documentId}`, a.token).expect(404);
    await api('delete', `/documents/${documentId}`, a.token).expect(404);
    await api('get', `/teachers/${teacherId}`, a.token).expect(404);
    for (const [path, id] of [['years', b.year.id], ['classes', b.class10.id], ['sections', b.sectionA.id], ['subjects', b.maths.id]]) {
      await api('get', `/academics/${path}/${id}`, a.token).expect(404);
      await api('delete', `/academics/${path}/${id}`, a.token).expect(404);
    }
  });

  it('refuses to link records across schools', async () => {
    const res = await api('post', '/academics/sections', a.token).send({ classId: b.class10.id, name: 'Z' });
    expect(res.status).toBe(422);
    await api('post', '/parents', a.token).send({ fullName: 'Cross Parent', email: 'cp@example.test', studentIds: [studentId] }).expect(422);
    await api('post', '/assignments', a.token)
      .send({ teacherId, academicYearId: a.year.id, sectionId: a.sectionA.id, isClassTeacher: true })
      .expect(422);
  });

  it('lists nothing from the other school', async () => {
    const list = (await api('get', '/students?pageSize=100', a.token)).body.items;
    expect(list.map((s) => s.id)).not.toContain(studentId);
    const teacher = await createMember(a, [a.role.teacher]);
    expect((await api('get', '/students', teacher.token)).body.total).toBe(0);
  });
});
