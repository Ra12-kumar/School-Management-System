import { expect, test } from '@playwright/test';
import { newPage, PASSWORD, registerSchool, shot } from './helpers.js';

test('two schools work independently and roles see different things', async ({ browser }) => {
  const errors = [];
  const alpha = await newPage(browser, errors);

  await alpha.goto('/login');
  await shot(alpha, '01-login');
  await registerSchool(alpha, 'Alpha Public School', 'alpha-school', 'head@alpha.test');
  await expect(alpha.getByText('Recent activity')).toBeVisible();
  await shot(alpha, '02-overview');

  await alpha.reload();
  await expect(alpha.getByRole('heading', { name: /Welcome/ })).toBeVisible();

  await alpha.getByRole('link', { name: 'Users', exact: true }).click();
  await alpha.getByRole('button', { name: 'Add user' }).click();
  await alpha.getByRole('dialog').getByLabel('Full name').fill('Asha Verma');
  await alpha.getByRole('dialog').getByLabel('Email').fill('asha@alpha.test');
  await alpha.getByRole('checkbox', { name: /^Teacher/ }).check();
  await shot(alpha, '03-add-user');
  await alpha.getByRole('button', { name: 'Create account' }).click();
  const link = await alpha.getByRole('textbox', { name: 'One time password link' }).inputValue();
  await alpha.getByRole('button', { name: 'Close' }).click();
  await expect(alpha.getByRole('cell', { name: /Asha Verma/ })).toBeVisible();
  await shot(alpha, '04-users');

  const teacher = await newPage(browser, errors, { width: 390, height: 800 });
  await teacher.goto(link);
  await teacher.getByLabel('New password').fill(PASSWORD);
  await teacher.getByLabel('Repeat password').fill(PASSWORD);
  await teacher.getByRole('button', { name: 'Save password' }).click();
  await expect(teacher.getByText('Your password is set')).toBeVisible();
  await teacher.getByRole('link', { name: 'Go to sign in' }).click();
  await teacher.getByLabel('School code').fill('alpha-school');
  await teacher.getByLabel('Email').fill('asha@alpha.test');
  await teacher.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await teacher.getByRole('button', { name: 'Sign in' }).click();
  await expect(teacher.getByRole('heading', { name: 'Welcome, Asha Verma' })).toBeVisible();
  await shot(teacher, '05-teacher-mobile');
  await teacher.getByRole('button', { name: 'Open menu' }).click();
  await expect(teacher.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
  await shot(teacher, '06-teacher-menu');
  await teacher.goto('/users');
  await expect(teacher.getByText('Page not available')).toBeVisible();

  const bravo = await newPage(browser, errors);
  await registerSchool(bravo, 'Bravo Academy', 'bravo-academy', 'head@bravo.test');
  await bravo.getByRole('link', { name: 'Users', exact: true }).click();
  await expect(bravo.getByRole('cell', { name: /Bravo Academy Admin/ })).toBeVisible();
  await expect(bravo.getByText(/Asha|Alpha/)).toHaveCount(0);
  await bravo.getByRole('searchbox', { name: 'Search', exact: true }).fill('asha');
  await expect(bravo.getByText('No matches')).toBeVisible();

  await alpha.getByRole('link', { name: 'Roles and permissions' }).click();
  await alpha.getByRole('button', { name: 'New role' }).click();
  await alpha.getByLabel('Role name').fill('Accountant');
  await alpha.getByRole('checkbox', { name: 'Record fee payments' }).check();
  await shot(alpha, '07-new-role');
  await alpha.getByRole('button', { name: 'Create role' }).click();
  await expect(alpha.getByRole('cell', { name: /Accountant/ })).toBeVisible();
  await alpha.getByRole('link', { name: 'Audit log' }).first().click();
  await expect(alpha.getByRole('cell', { name: 'Role: created' })).toBeVisible();
  await shot(alpha, '08-audit');
  await alpha.getByRole('link', { name: 'School profile' }).click();
  await alpha.getByLabel('City').fill('Lucknow');
  await alpha.getByRole('button', { name: 'Save changes' }).click();
  await expect(alpha.getByText('School profile saved')).toBeVisible();
  await alpha.getByRole('link', { name: 'My account' }).first().click();
  await expect(alpha.getByText('This session')).toBeVisible();
  await shot(alpha, '09-account');
  await alpha.getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await expect(alpha.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  expect(errors).toEqual([]);
});
