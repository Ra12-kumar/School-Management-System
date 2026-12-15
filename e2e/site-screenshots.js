// Makes the pictures on the public pages from a throwaway database holding an invented school,
// so that no real record can appear on them. Run `npm run build` first, then:
//   node e2e/site-screenshots.js
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

await import('./server.js');

const BASE = 'http://localhost:4100';
const media = (name) => fileURLToPath(new URL(`../server/src/public-site/media/${name}`, import.meta.url));
const PASSWORD = 'correct horse battery';

async function call(method, path, token, body) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-requested-with': 'school-crm', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

for (let i = 0; ; i += 1) {
  if ((await fetch(`${BASE}/health/ready`).catch(() => null))?.ok) break;
  if (i > 100) throw new Error('The server did not start');
  await new Promise((done) => setTimeout(done, 300));
}

// The invented school, then a demonstration copy of it filled with students.
const source = await call('POST', '/auth/register-school', null, {
  school: { name: 'Sunrise Public School', code: 'sunrise' },
  admin: { fullName: 'Asha Rao', email: 'head@sunrise.example', password: PASSWORD },
  acceptTerms: true,
});
for (let n = 1; n <= 5; n += 1) {
  const schoolClass = await call('POST', '/academics/classes', source.accessToken, { name: `Class ${n}`, sortOrder: n });
  await call('POST', '/academics/sections', source.accessToken, { classId: schoolClass.id, name: 'A' });
}
const credentials = join(tmpdir(), 'site-demo.env');
execFileSync(process.execPath, [fileURLToPath(new URL('../server/scripts/demo-data.js', import.meta.url)), 'sunrise'], {
  env: { ...process.env, DEMO_CREDENTIALS_FILE: credentials },
  stdio: 'pipe',
});
const demoPassword = /DEMO_PASSWORD=(.+)/.exec(readFileSync(credentials, 'utf8'))[1].trim();
rmSync(credentials);
const { accessToken: admin } = await call('POST', '/auth/login', null, { schoolCode: 'demo-sunrise', email: 'admin@demo.example', password: demoPassword });

const year = (await call('GET', '/academics/years', admin)).items[0];
const classes = (await call('GET', '/academics/classes', admin)).items;
const sections = (await call('GET', '/academics/sections', admin)).items;
const students = (await call('GET', '/students?pageSize=100', admin)).items;
const top = classes.at(-1);
const section = sections.find((s) => s.classId === top.id);
const inSection = students.filter((s) => s.enrollment?.sectionId === section.id);

const category = await call('POST', '/fees/categories', admin, { name: 'Tuition fee' });
for (const schoolClass of classes) {
  const structure = await call('POST', '/fees/structures', admin, {
    academicYearId: year.id, classId: schoolClass.id, name: `${schoolClass.name} fees`,
    items: [{ categoryId: category.id, amount: '1200', frequency: 'MONTHLY', firstDueDate: '2026-04-10' }],
  });
  await call('POST', `/fees/structures/${structure.id}/assign`, admin, {});
}
for (const student of students.slice(0, 20)) {
  const response = await fetch(`${BASE}/api/v1/fees/students/${student.id}/payments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}`, 'idempotency-key': `shot-${student.id}` },
    body: JSON.stringify({ amount: '7200', method: 'UPI' }),
  });
  if (!response.ok) throw new Error(`payment: ${response.status}`);
}

const subjects = [];
for (const [code, name] of [['ENG', 'English'], ['MAT', 'Mathematics'], ['SCI', 'Science']]) {
  const subject = await call('POST', '/academics/subjects', admin, { code, name });
  await call('POST', '/academics/class-subjects', admin, { classId: top.id, subjectId: subject.id });
  subjects.push(subject);
}
const exam = await call('POST', '/exams', admin, { academicYearId: year.id, name: 'Annual examination' });
for (const [i, subject] of subjects.entries()) {
  await call('POST', `/exams/${exam.id}/subjects`, admin, { classId: top.id, subjectId: subject.id, date: `2027-03-0${i + 2}`, startTime: '09:30', maxMarks: 80 });
}
const today = new Date().toISOString().slice(0, 10);
await call('PUT', '/attendance/register', admin, {
  sectionId: section.id, date: today,
  entries: inSection.map((s, i) => ({ studentId: s.id, status: i === 2 ? 'ABSENT' : i === 4 ? 'LATE' : 'PRESENT' })),
});

const parent = await call('POST', '/parents', admin, { fullName: 'Parent of a demo student', email: 'parent@demo.example', studentIds: [inSection[0].id] });
await call('POST', '/auth/set-password', null, { token: parent.activation.url.split('#token=')[1], password: demoPassword });

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' });

async function signIn(email, viewport) {
  const page = await browser.newPage({ viewport });
  await page.goto(`${BASE}/login`);
  await page.getByLabel('School code').fill('demo-sunrise');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: /^Welcome/ }).waitFor();
  return page;
}

const settle = async (page) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.locator('[aria-busy="true"], .skeleton').first().waitFor({ state: 'detached' }).catch(() => {});
  await page.waitForTimeout(700);
};

// The browser itself converts to WebP, so no image library is needed.
async function save(page, name) {
  await settle(page);
  const png = (await page.screenshot()).toString('base64');
  const webp = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.82).split(',')[1];
  }, png).catch(async () => null);
  if (!webp) throw new Error(`could not convert ${name}`);
  writeFileSync(media(`${name}.webp`), Buffer.from(webp, 'base64'));
  console.log(`${name}.webp ${Math.round(Buffer.from(webp, 'base64').length / 1024)} KB`);
}

const office = await signIn('admin@demo.example', { width: 1280, height: 800 });
await save(office, 'dashboard');
await office.goto(`${BASE}/students`);
await save(office, 'students');
await office.goto(`${BASE}/fees`);
await save(office, 'fees');
await office.goto(`${BASE}/attendance`);
await settle(office);
await office.getByLabel('Class').first().selectOption(section.id);
await save(office, 'attendance');
await office.goto(`${BASE}/exams/${exam.id}`);
await save(office, 'exams');
await office.setViewportSize({ width: 1200, height: 630 });
await office.goto(`${BASE}/`);
await settle(office);
writeFileSync(media('social.jpg'), await office.screenshot({ type: 'jpeg', quality: 80 }));

const family = await signIn('parent@demo.example', { width: 390, height: 844 });
await family.locator('a[href^="/students/"]').first().click();
await family.getByRole('link', { name: 'Attendance and results' }).click();
await save(family, 'parent');

await browser.close();
process.exit(0);
