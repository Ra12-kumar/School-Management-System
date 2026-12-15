import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, PASSWORD, registerSchool, shot } from './helpers.js';

const pdf = Buffer.from('%PDF-1.4\n%%EOF');

async function prepare(request) {
  const login = await request.post('/api/v1/auth/login', { data: { schoolCode: 'birch-school', email: 'head@birch.test', password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const post = async (path, data, extra = {}) => {
    const res = await request.post(`/api/v1${path}`, { headers: { ...headers, ...extra }, data });
    expect(res.ok(), `${path} ${res.status()}`).toBeTruthy();
    return res.status() === 204 ? null : res.json();
  };
  const year = await post('/academics/years', { name: 'Current', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true });
  const cls = await post('/academics/classes', { name: 'Class 7', sortOrder: 7 });
  const section = await post('/academics/sections', { classId: cls.id, name: 'A' });
  const a = await post('/admissions', {
    studentName: 'Kabir Shah', dateOfBirth: '2014-02-01', gender: 'MALE', parentPhone: '9800000011',
    parentEmail: 'shah@birch.test', fatherName: 'Nikhil Shah', classId: cls.id, academicYearId: year.id, status: 'APPLICATION',
  });
  await post(`/documents/admissions/${a.id}?kind=Certificate`, pdf, { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'c.pdf' });
  await post(`/admissions/${a.id}/status`, { status: 'VERIFICATION' });
  const detail = await (await request.get(`/api/v1/admissions/${a.id}`, { headers })).json();
  for (const d of detail.documents) await post(`/documents/${d.id}/verify`, {});
  await post(`/admissions/${a.id}/status`, { status: 'APPROVED' });
  const enrolled = await post(`/admissions/${a.id}/enroll`, { sectionId: section.id, admissionDate: '2026-04-10', createParentAccount: true });
  return { parentLink: enrolled.activations.find((x) => x.for === 'parent').url };
}

test('announcement, parent inbox, consent and the send history', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const errors = [];
  const admin = await newPage(browser, errors);
  await registerSchool(admin, 'Birch School', 'birch-school', 'head@birch.test');
  const { parentLink } = await prepare(request);

  const parent = await newPage(browser, errors, { width: 390, height: 844 });
  await activate(parent, parentLink, 'birch-school', 'shah@birch.test');
  await parent.getByRole('button', { name: 'Open menu' }).click();
  await nav(parent, 'My account');
  await parent.getByLabel('Email', { exact: true }).check();
  await parent.getByRole('button', { name: 'Save preferences' }).click();
  await expect(parent.getByText('Preferences saved')).toBeVisible();

  await nav(admin, 'Messages');
  await admin.getByRole('tab', { name: 'Announcements' }).click();
  await admin.getByRole('button', { name: 'New announcement' }).click();
  await dialog(admin).getByLabel('Title').fill('School closes early on Friday');
  await dialog(admin).getByLabel('Message').fill('Classes end at 12:30.');
  await dialog(admin).getByLabel('Send to').selectOption('PARENTS');
  await dialog(admin).getByRole('button', { name: 'Publish' }).click();
  await expect(admin.getByRole('heading', { name: 'School closes early on Friday' })).toBeVisible();

  await parent.getByRole('link', { name: /^Messages/ }).click();
  await expect(parent.getByRole('heading', { name: /School closes early|Announcement/ }).first()).toBeVisible();
  await expect(parent.getByText('Classes end at 12:30.').first()).toBeVisible();
  await shot(parent, '50-parent-messages');
  await parent.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(parent.getByText('Unread')).toHaveCount(0);

  // The Communication screen is hidden. Sending and history are covered by server/tests/communication.test.js.
  await expect(admin.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Communication', exact: true })).toHaveCount(0);

  expect(errors).toEqual([]);
});
