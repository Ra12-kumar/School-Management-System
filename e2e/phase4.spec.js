import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, PASSWORD, registerSchool, shot } from './helpers.js';

const iso = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const pdf = Buffer.from('%PDF-1.4\n%%EOF');

async function prepare(request) {
  const login = await request.post('/api/v1/auth/login', { data: { schoolCode: 'cedar-school', email: 'head@cedar.test', password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const post = async (path, data, extra = {}) => {
    const res = await request.post(`/api/v1${path}`, { headers: { ...headers, ...extra }, data });
    expect(res.ok(), `${path} ${res.status()}`).toBeTruthy();
    return res.status() === 204 ? null : res.json();
  };
  const year = await post('/academics/years', { name: 'Current', startDate: iso(-150), endDate: iso(200), isCurrent: true });
  const cls = await post('/academics/classes', { name: 'Class 9', sortOrder: 9 });
  const section = await post('/academics/sections', { classId: cls.id, name: 'A' });
  const maths = await post('/academics/subjects', { code: 'MAT', name: 'Mathematics' });
  await post('/academics/class-subjects', { classId: cls.id, subjectId: maths.id });
  const campus = await post('/locations/campuses', { name: 'Main campus' });
  await post('/locations/classrooms', { locationId: campus.id, name: 'Hall', roomNumber: '1', benchCount: 4, studentsPerBench: 2, benchesPerRow: 2 });

  let parentLink;
  for (const name of ['Aarav Das', 'Diya Sen', 'Ishaan Roy']) {
    const first = name === 'Aarav Das';
    const a = await post('/admissions', {
      studentName: name, dateOfBirth: '2012-01-05', gender: 'MALE', parentPhone: '9800000000',
      ...(first && { parentEmail: 'das@cedar.test', fatherName: 'Vikram Das' }), classId: cls.id, academicYearId: year.id, status: 'APPLICATION',
    });
    await post(`/documents/admissions/${a.id}?kind=Certificate`, pdf, { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'c.pdf' });
    await post(`/admissions/${a.id}/status`, { status: 'VERIFICATION' });
    const detail = await (await request.get(`/api/v1/admissions/${a.id}`, { headers })).json();
    for (const d of detail.documents) await post(`/documents/${d.id}/verify`, {});
    await post(`/admissions/${a.id}/status`, { status: 'APPROVED' });
    const enrolled = await post(`/admissions/${a.id}/enroll`, { sectionId: section.id, admissionDate: iso(-100), createParentAccount: first });
    if (first) parentLink = enrolled.activations.find((x) => x.for === 'parent').url;
  }
  const teacher = await post('/teachers', { fullName: 'Nisha Menon', email: 'nisha@cedar.test', createAccount: true });
  await post('/assignments', { teacherId: (teacher.teacher ?? teacher).id, academicYearId: year.id, sectionId: section.id, subjectId: maths.id });
  return { parentLink, teacherLink: teacher.activation.url };
}

test('timetable, register, marks, seating and the family view', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const errors = [];
  const admin = await newPage(browser, errors);
  await registerSchool(admin, 'Cedar School', 'cedar-school', 'head@cedar.test');
  const { parentLink, teacherLink } = await prepare(request);

  await nav(admin, 'Timetables');
  await admin.getByRole('tab', { name: 'Periods' }).click();
  await admin.getByRole('button', { name: 'Add period' }).click();
  await dialog(admin).getByLabel('Name').fill('Period 1');
  await dialog(admin).getByLabel('Starts').fill('09:00');
  await dialog(admin).getByLabel('Ends').fill('09:45');
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('cell', { name: 'Period 1' })).toBeVisible();
  await admin.getByRole('tab', { name: 'By section' }).click();
  await admin.getByLabel('Section').selectOption({ label: 'Class 9 A' });
  await admin.getByRole('button', { name: 'Start a timetable' }).click();
  await admin.getByRole('button', { name: 'Monday Period 1' }).click();
  await dialog(admin).getByLabel('Subject').selectOption({ label: 'Mathematics' });
  await dialog(admin).getByLabel('Teacher').selectOption({ label: 'Nisha Menon' });
  await dialog(admin).getByLabel('Room').selectOption({ label: 'Hall' });
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('button', { name: 'Monday Period 1' })).toContainText('Mathematics');
  await admin.getByRole('button', { name: 'Publish' }).click();
  await expect(admin.getByText('Published', { exact: true })).toBeVisible();
  await shot(admin, '30-timetable');

  await nav(admin, 'Examinations');
  await admin.getByRole('button', { name: 'Add examination' }).click();
  await dialog(admin).getByLabel('Name').fill('Half yearly');
  await dialog(admin).getByLabel('Academic year').selectOption({ label: 'Current (current)' });
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await admin.getByLabel('Class for the new paper').selectOption({ label: 'Class 9' });
  await admin.getByRole('button', { name: 'Add paper' }).click();
  await dialog(admin).getByLabel('Subject').selectOption({ label: 'Mathematics' });
  await dialog(admin).getByLabel('Date').fill(iso(7));
  await dialog(admin).getByLabel('Maximum marks').fill('50');
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('link', { name: 'Open sheet' })).toBeVisible();

  const teacher = await newPage(browser, errors);
  await activate(teacher, teacherLink, 'cedar-school', 'nisha@cedar.test');
  await nav(teacher, 'Attendance');
  await teacher.getByLabel('Class').selectOption({ label: 'Class 9 A' });
  await teacher.getByRole('radiogroup', { name: 'Attendance of Diya Sen' }).getByLabel('Absent').check();
  await teacher.getByRole('button', { name: 'Submit register' }).click();
  await expect(teacher.getByText('This register has been submitted.')).toBeVisible();
  await shot(teacher, '31-register');
  await nav(teacher, 'My timetable');
  await expect(teacher.getByText('My teaching week')).toBeVisible();
  await nav(teacher, 'Homework');
  await teacher.getByRole('button', { name: 'Set homework' }).click();
  await dialog(teacher).getByLabel('Section').selectOption({ label: 'Class 9 A' });
  await dialog(teacher).getByLabel('Subject').selectOption({ label: 'Mathematics' });
  await dialog(teacher).getByLabel('Title').fill('Chapter 3 exercises');
  await dialog(teacher).getByLabel('Due date').fill(iso(3));
  await dialog(teacher).getByRole('button', { name: 'Save' }).click();
  await expect(teacher.getByRole('cell', { name: /Chapter 3/ })).toBeVisible();
  await nav(teacher, 'Examinations');
  await teacher.getByRole('link', { name: 'Half yearly' }).click();
  await teacher.getByRole('link', { name: 'Open sheet' }).click();
  await teacher.getByLabel('Marks of Aarav Das').fill('46');
  await teacher.getByLabel('Marks of Diya Sen').fill('31');
  await teacher.getByLabel('Ishaan Roy was absent').check();
  await teacher.getByRole('button', { name: 'Save and submit' }).click();
  await expect(teacher.getByText('Submitted. Ask the exam office')).toBeVisible();

  await admin.reload();
  await admin.getByRole('button', { name: 'Publish results' }).click();
  await expect(admin.getByRole('link', { name: 'Aarav Das' })).toBeVisible();
  await shot(admin, '32-exam');

  await nav(admin, 'Exam seating');
  await admin.getByLabel('Examination').selectOption({ label: 'Half yearly' });
  await admin.getByLabel('Paper date').selectOption({ index: 1 });
  await admin.getByLabel(/Hall, 4 benches/).check();
  await admin.getByRole('button', { name: 'Make plan' }).click();
  await expect(admin.getByRole('heading', { name: /Half yearly/ })).toBeVisible();
  const first = admin.getByRole('button', { name: /bench 1, seat 1:/ });
  const occupant = (await first.getAttribute('aria-label')).split(': ')[1];
  await first.click();
  await admin.getByRole('button', { name: /bench 4, seat 2:/ }).click();
  await expect(admin.getByRole('button', { name: `Room Hall, bench 4, seat 2: ${occupant}` })).toBeVisible();
  await admin.getByRole('button', { name: 'Publish' }).click();
  await expect(admin.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  await shot(admin, '33-seating');

  const parent = await newPage(browser, errors, { width: 390, height: 844 });
  await activate(parent, parentLink, 'cedar-school', 'das@cedar.test');
  await parent.getByRole('link', { name: 'Aarav Das' }).click();
  await parent.getByRole('link', { name: 'Attendance and results' }).click();
  await expect(parent.getByText('School days: 1.')).toBeVisible();
  await expect(parent.getByText('Mathematics: 46 of 50')).toBeVisible();
  await expect(parent.getByRole('cell', { name: /Hall, bench/ })).toBeVisible();
  await expect(parent.getByText('Chapter 3 exercises')).toBeVisible();
  await shot(parent, '34-progress-mobile');

  expect(errors).toEqual([]);
});
