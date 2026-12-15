import { expect, test } from '@playwright/test';
import { dialog, nav, newPage, registerSchool, shot } from './helpers.js';

test('teacher subject specialisation and filter', async ({ browser }) => {
  const errors = [];
  const page = await newPage(browser, errors);
  await registerSchool(page, 'Lakeside School', 'lakeside-school', 'head@lakeside.test');

  await nav(page, 'Academics');
  await page.getByRole('tab', { name: 'Subjects', exact: true }).click();
  for (const [code, name] of [['MAT', 'Maths'], ['SCI', 'Science']]) {
    await page.getByRole('button', { name: 'Add subject' }).click();
    await dialog(page).getByLabel('Code').fill(code);
    await dialog(page).getByLabel('Name').fill(name);
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
  }

  await nav(page, 'Teachers and staff');
  for (const [name, subject] of [['Meena Iyer', 'Maths (MAT)'], ['Ravi Das', 'Science (SCI)']]) {
    await page.getByRole('button', { name: 'Add teacher' }).click();
    await dialog(page).getByLabel('Full name').fill(name);
    await dialog(page).getByLabel('Email').fill(`${name.split(' ')[0].toLowerCase()}@lakeside.test`);
    await dialog(page).getByLabel('Subject specialisation').selectOption({ label: subject });
    await dialog(page).getByLabel('Create a sign in account').uncheck();
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('cell', { name: new RegExp(name) })).toBeVisible();
  }

  await page.getByRole('combobox', { name: 'Subject', exact: true }).selectOption({ label: 'Maths (MAT)' });
  await expect(page.getByRole('cell', { name: /Ravi Das/ })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: /Meena Iyer/ })).toBeVisible();
  await expect(page.getByText('1 to 1 of 1')).toBeVisible();
  await shot(page, '80-teacher-specialisation');
  expect(errors).toEqual([]);
});
