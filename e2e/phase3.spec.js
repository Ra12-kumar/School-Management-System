import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, PASSWORD, registerSchool, shot } from './helpers.js';

const pdf = Buffer.from('%PDF-1.4\n%%EOF');

// Academic records are set up through the API; the journey under test is the money.
async function prepare(request) {
  const login = await request.post('/api/v1/auth/login', { data: { schoolCode: 'lotus-school', email: 'head@lotus.test', password: PASSWORD } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const post = async (path, data, extra = {}) => {
    const res = await request.post(`/api/v1${path}`, { headers: { ...headers, ...extra }, data });
    expect(res.ok(), `${path} ${res.status()}`).toBeTruthy();
    return res.status() === 204 ? null : res.json();
  };
  const year = await post('/academics/years', { name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: true });
  const cls = await post('/academics/classes', { name: 'Class 8', sortOrder: 8 });
  const section = await post('/academics/sections', { classId: cls.id, name: 'A' });
  const admission = await post('/admissions', {
    studentName: 'Kabir Singh', dateOfBirth: '2013-02-10', gender: 'MALE', parentPhone: '9812300000', parentEmail: 'singh@lotus.test',
    fatherName: 'Harpreet Singh', classId: cls.id, academicYearId: year.id, status: 'APPLICATION',
  });
  await post(`/documents/admissions/${admission.id}?kind=Certificate`, pdf, { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'c.pdf' });
  await post(`/admissions/${admission.id}/status`, { status: 'VERIFICATION' });
  const detail = await (await request.get(`/api/v1/admissions/${admission.id}`, { headers })).json();
  for (const d of detail.documents) await post(`/documents/${d.id}/verify`, {});
  await post(`/admissions/${admission.id}/status`, { status: 'APPROVED' });
  const enrolled = await post(`/admissions/${admission.id}/enroll`, { sectionId: section.id, admissionDate: '2026-04-02', createParentAccount: true });
  await post('/teachers', { fullName: 'Farah Khan', email: 'farah@lotus.test' });
  return enrolled.activations.find((a) => a.for === 'parent').url;
}

test('fee structure to receipt, salary to slip, parent sees fees', async ({ browser, request }) => {
  const errors = [];
  const page = await newPage(browser, errors);
  await registerSchool(page, 'Lotus School', 'lotus-school', 'head@lotus.test');
  const parentLink = await prepare(request);

  await nav(page, 'Fees');
  await page.getByRole('tab', { name: 'Categories' }).click();
  await page.getByRole('button', { name: 'Add category' }).click();
  await dialog(page).getByLabel('Name').fill('Tuition');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Tuition' })).toBeVisible();

  await page.getByRole('tab', { name: 'Structures' }).click();
  await page.getByRole('button', { name: 'Add fee structure' }).click();
  const form = dialog(page);
  await form.getByLabel('Name').fill('Class 8 fees');
  await form.getByLabel('Academic year').selectOption({ label: '2026-27 (current)' });
  await form.getByLabel('Class').selectOption({ label: 'Class 8' });
  await form.getByLabel('Category').selectOption({ label: 'Tuition' });
  await form.getByLabel('Amount').fill('1500');
  await form.getByLabel('How often').selectOption('QUARTERLY');
  await form.getByLabel('First due date').fill('2026-04-10');
  await form.getByRole('button', { name: 'Save structure' }).click();
  await expect(page.getByRole('cell', { name: 'Class 8 fees' })).toBeVisible();
  await page.getByRole('button', { name: 'Charge the class' }).click();
  await expect(page.getByText('New charges: 4.')).toBeVisible();

  await page.getByRole('tab', { name: 'Outstanding' }).click();
  await page.getByRole('link', { name: 'Kabir Singh' }).click();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await dialog(page).getByLabel('Amount').fill('2000');
  await dialog(page).getByLabel('Method').selectOption('UPI');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Payment recorded')).toBeVisible();
  await expect(page.getByRole('cell', { name: /RCPT-/ })).toBeVisible();
  const receipt = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Receipt' }).click();
  expect((await receipt).suggestedFilename()).toMatch(/RCPT-.*\.pdf/);
  await shot(page, '20-student-fees');

  await nav(page, 'Fees');
  await expect(page.getByText('Collected this month')).toBeVisible();
  await shot(page, '21-fee-summary');

  await nav(page, 'Payroll');
  await page.getByRole('tab', { name: 'Salaries' }).click();
  await page.getByRole('button', { name: 'Set salary' }).click();
  await dialog(page).getByLabel('Basic salary per month').fill('42000');
  await dialog(page).getByRole('button', { name: 'Add component' }).click();
  await dialog(page).getByLabel('Component', { exact: true }).fill('House rent');
  await dialog(page).getByLabel('Amount').fill('8000');
  await dialog(page).getByRole('button', { name: 'Save salary' }).click();
  await expect(page.getByRole('button', { name: 'Edit salary' })).toBeVisible();
  await page.getByRole('tab', { name: 'Monthly slips' }).click();
  await page.getByRole('button', { name: 'Create drafts' }).click();
  await expect(page.getByRole('cell', { name: /Farah Khan/ })).toBeVisible();
  await page.getByRole('button', { name: 'Approve drafts' }).click();
  await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await dialog(page).getByLabel('Method').selectOption('BANK_TRANSFER');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Paid', exact: true })).toBeVisible();
  await shot(page, '22-payroll');

  const parent = await newPage(browser, errors, { width: 390, height: 844 });
  await activate(parent, parentLink, 'lotus-school', 'singh@lotus.test');
  await parent.getByRole('link', { name: 'Kabir Singh' }).click();
  await parent.getByRole('link', { name: 'Fees and receipts' }).click();
  await expect(parent.getByText('Payments and receipts')).toBeVisible();
  await expect(parent.getByRole('button', { name: 'Receipt' })).toBeVisible();
  await expect(parent.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
  await expect(parent.getByRole('button', { name: 'Refund' })).toHaveCount(0);
  await shot(parent, '23-parent-fees');

  expect(errors).toEqual([]);
});
