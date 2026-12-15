import { api } from './helpers.js';

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');

const make = async (path, token, body) => (await api('post', path, token).send(body).expect(201)).body;

export async function setupAcademics(school) {
  const t = school.token;
  const year = await make('/academics/years', t, { name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true });
  const nextYear = await make('/academics/years', t, { name: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31' });
  const class10 = await make('/academics/classes', t, { name: 'Class 10', sortOrder: 10 });
  const sectionA = await make('/academics/sections', t, { classId: class10.id, name: 'A' });
  const sectionB = await make('/academics/sections', t, { classId: class10.id, name: 'B' });
  const maths = await make('/academics/subjects', t, { code: 'MAT', name: 'Mathematics' });
  const english = await make('/academics/subjects', t, { code: 'ENG', name: 'English' });
  await make('/academics/class-subjects', t, { classId: class10.id, subjectId: maths.id });
  await make('/academics/class-subjects', t, { classId: class10.id, subjectId: english.id });
  return Object.assign(school, { year, nextYear, class10, sectionA, sectionB, maths, english });
}

// Runs an application through to enrolment and returns the student id.
export async function admit(school, name, sectionId, { studentId, yearId } = {}) {
  const t = school.token;
  const admission = await make('/admissions', t, {
    studentName: name, dateOfBirth: '2011-06-15', gender: 'MALE', parentPhone: '9876501234',
    classId: school.class10.id, academicYearId: yearId ?? school.year.id, status: 'APPLICATION', studentId,
  });
  await api('post', `/documents/admissions/${admission.id}?kind=Certificate`, t).set('X-File-Name', 'c.pdf').send(PDF).expect(201);
  await api('post', `/admissions/${admission.id}/status`, t).send({ status: 'VERIFICATION' }).expect(200);
  const detail = (await api('get', `/admissions/${admission.id}`, t)).body;
  for (const d of detail.documents) await api('post', `/documents/${d.id}/verify`, t).expect(204);
  await api('post', `/admissions/${admission.id}/status`, t).send({ status: 'APPROVED' }).expect(200);
  const res = await api('post', `/admissions/${admission.id}/enroll`, t).send({ sectionId, admissionDate: '2026-04-05' });
  if (res.status !== 201) throw new Error(`enrol ${res.status}: ${res.body.error?.message}`);
  return res.body.studentId;
}
