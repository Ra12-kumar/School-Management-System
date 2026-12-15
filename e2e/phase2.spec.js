import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, registerSchool, shot } from './helpers.js';

const pdf = { name: 'birth.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };

test('academic setup, admission to enrolment, parent view', async ({ browser }) => {
  const errors = [];
  const page = await newPage(browser, errors);
  await registerSchool(page, 'Sunrise School', 'sunrise-school', 'head@sunrise.test');

  await nav(page, 'Academics');
  await page.getByRole('button', { name: 'Add academic year' }).click();
  await dialog(page).getByLabel('Name').fill('2026-27');
  await dialog(page).getByLabel('Starts').fill('2026-04-01');
  await dialog(page).getByLabel('Ends').fill('2027-03-31');
  await dialog(page).getByLabel('This is the current year').check();
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '2026-27' })).toBeVisible();

  await page.getByRole('tab', { name: 'Classes' }).click();
  await page.getByRole('button', { name: 'Add class' }).click();
  await dialog(page).getByLabel('Name').fill('Class 10');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Class 10' })).toBeVisible();

  await page.getByRole('tab', { name: 'Sections' }).click();
  await page.getByRole('button', { name: 'Add section' }).click();
  await dialog(page).getByLabel('Class').selectOption({ label: 'Class 10' });
  await dialog(page).getByLabel('Section name').fill('A');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'A', exact: true })).toBeVisible();

  await nav(page, 'Admissions');
  await page.getByRole('button', { name: 'New inquiry' }).click();
  const form = dialog(page);
  await form.getByLabel('Student full name').fill('Ananya Sharma');
  await form.getByLabel('Date of birth').fill('2011-03-14');
  await form.getByLabel('Gender').selectOption('FEMALE');
  await form.getByLabel('Father name').fill('Rakesh Sharma');
  await form.getByLabel('Parent mobile').fill('9812345678');
  await form.getByLabel('Parent email').fill('rakesh@sunrise.test');
  await form.getByLabel('Applying for class').selectOption({ label: 'Class 10' });
  await form.getByLabel('Academic year').selectOption({ label: '2026-27 (current)' });
  await form.getByRole('button', { name: 'Save inquiry' }).click();
  await expect(page.getByRole('heading', { name: 'Ananya Sharma' })).toBeVisible();

  await page.getByRole('button', { name: 'Mark as application' }).click();
  await page.getByTestId('document-input').setInputFiles(pdf);
  await expect(page.getByText('birth.pdf')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('birth.pdf');
  await page.getByRole('button', { name: 'Send for verification' }).click();
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Enrol student' }).click();
  await dialog(page).getByLabel('Section').selectOption({ label: 'Class 10 A' });
  await dialog(page).getByRole('button', { name: 'Enrol' }).click();
  const link = await dialog(page).getByRole('textbox', { name: 'One time password link' }).inputValue();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await shot(page, '10-admission');

  await nav(page, 'Students');
  await page.getByRole('link', { name: 'Ananya Sharma' }).click();
  await expect(page.getByText('Academic history')).toBeVisible();
  await shot(page, '11-student-profile');

  await nav(page, 'Teachers and staff');
  await page.getByRole('button', { name: 'Add teacher' }).click();
  await dialog(page).getByLabel('Full name').fill('Meena Iyer');
  await dialog(page).getByLabel('Email').fill('meena@sunrise.test');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByText('One time password link').first()).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await shot(page, '12-teachers');

  const parent = await newPage(browser, errors, { width: 390, height: 844 });
  await activate(parent, link, 'sunrise-school', 'rakesh@sunrise.test');
  await expect(parent.getByRole('link', { name: 'Ananya Sharma' })).toBeVisible();
  await shot(parent, '13-parent-mobile');
  await parent.getByRole('link', { name: 'Ananya Sharma' }).click();
  await expect(parent.getByText('Academic history')).toBeVisible();
  await expect(parent.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await parent.goto('/account');
  await parent.getByLabel('WhatsApp').check();
  await parent.getByRole('button', { name: 'Save preferences' }).click();
  await expect(parent.getByText('Preferences saved')).toBeVisible();

  expect(errors).toEqual([]);
});
