import { expect, test } from '@playwright/test';
import { dialog, nav, newPage, PASSWORD, registerSchool, shot } from './helpers.js';

const pdf = Buffer.from('%PDF-1.4\n%%EOF');
// A small but real picture, so the browser can draw it.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAADklEQVR4nGNQSz2DjBgACZgQz7Uc4qQAAAAASUVORK5CYII=', 'base64');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function prepare(request) {
  const login = await request.post('/api/v1/auth/login', { data: { schoolCode: 'maple-school', email: 'head@maple.test', password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const post = async (path, data, extra = {}) => {
    const res = await request.post(`/api/v1${path}`, { headers: { ...headers, ...extra }, data });
    expect(res.ok(), `${path} ${res.status()}`).toBeTruthy();
    return res.status() === 204 ? null : res.json();
  };
  const year = await post('/academics/years', { name: 'Current', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true });
  const cls = await post('/academics/classes', { name: 'Class 6', sortOrder: 6 });
  const section = await post('/academics/sections', { classId: cls.id, name: 'A' });
  const admit = async (studentName) => {
    const a = await post('/admissions', { studentName, dateOfBirth: '2015-03-03', gender: 'FEMALE', parentPhone: '9800000022', classId: cls.id, academicYearId: year.id, status: 'APPLICATION' });
    await post(`/documents/admissions/${a.id}?kind=Certificate`, pdf, { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'c.pdf' });
    await post(`/admissions/${a.id}/status`, { status: 'VERIFICATION' });
    const detail = await (await request.get(`/api/v1/admissions/${a.id}`, { headers })).json();
    for (const d of detail.documents) await post(`/documents/${d.id}/verify`, {});
    await post(`/admissions/${a.id}/status`, { status: 'APPROVED' });
    return (await post(`/admissions/${a.id}/enroll`, { sectionId: section.id, admissionDate: today() })).studentId;
  };
  const first = await admit('Meher Ali');
  await post(`/fees/students/${first}/charges`, { title: 'Term fee', amount: '2500', dueDate: today() });
  await post(`/fees/students/${first}/payments`, { amount: '1000', method: 'UPI' }, { 'Idempotency-Key': 'e2e-phase6-payment' });
  return { admit };
}

test('dashboard figures, live update, calendar and gallery', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const errors = [];
  const admin = await newPage(browser, errors, { width: 1366, height: 900 });
  await registerSchool(admin, 'Maple School', 'maple-school', 'head@maple.test');
  const { admit } = await prepare(request);

  await admin.reload();
  const dashboard = admin.getByRole('region', { name: 'Dashboard' });
  const figure = (label) => dashboard.locator('dl > div', { has: admin.getByText(label, { exact: true }) }).locator('dd').first();
  await expect(figure('Students')).toHaveText('1');
  await expect(figure('Collected on fees')).toContainText('1,000');
  await expect(figure('Pending fees')).toContainText('1,500');
  await expect(dashboard.locator('.recharts-surface').first()).toBeVisible();
  await shot(admin, '60-dashboard');

  // Someone else admits a student. The open dashboard follows without being reloaded.
  await admit('Rohan Iyer');
  await expect(figure('Students')).toHaveText('2', { timeout: 15_000 });

  await nav(admin, 'Calendar');
  await admin.getByRole('tab', { name: 'Events' }).click();
  await admin.getByRole('button', { name: 'Add event' }).click();
  await dialog(admin).getByLabel('Title').fill('Annual day');
  await dialog(admin).getByLabel('Kind').selectOption('ANNUAL_FUNCTION');
  await dialog(admin).getByLabel('Starts').fill(today());
  await dialog(admin).getByLabel('Publish so that people can see it').check();
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('cell', { name: 'Annual day' })).toBeVisible();
  await admin.getByRole('tab', { name: 'Month' }).click();
  await expect(admin.getByText('Annual day')).toBeVisible();
  await expect(admin.getByText('Fee due date')).toBeVisible();
  await shot(admin, '61-calendar');
  await admin.getByRole('tab', { name: 'Year' }).click();
  await expect(admin.getByRole('region', { name: 'December 2026' }).getByText('Annual day')).toBeVisible();

  // A photograph added to the record is shown on the profile.
  await nav(admin, 'Students');
  await admin.getByRole('link', { name: 'Meher Ali' }).click();
  await admin.getByLabel('Document type').selectOption('Photograph');
  await admin.getByTestId('document-input').setInputFiles({ name: 'meher.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => admin.getByRole('img', { name: 'Photograph of Meher Ali' }).evaluate((img) => img.naturalWidth).catch(() => 0)).toBe(4);

  // The Gallery screen is hidden.
  await expect(admin.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Gallery', exact: true })).toHaveCount(0);

  const phone = await newPage(browser, errors, { width: 390, height: 844 });
  await phone.goto('/login');
  await phone.getByLabel('School code').fill('maple-school');
  await phone.getByLabel('Email').fill('head@maple.test');
  await phone.getByLabel('Password').fill(PASSWORD);
  await phone.getByRole('button', { name: 'Sign in' }).click();
  await expect(phone.getByRole('region', { name: 'Dashboard' })).toBeVisible();
  await expect.poll(() => phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await shot(phone, '63-dashboard-phone');

  expect(errors).toEqual([]);
});
