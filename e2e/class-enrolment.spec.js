import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, registerSchool, shot } from './helpers.js';

const jpeg = { name: 'anu.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64') };

test('class teacher enrolls a student into their own class', async ({ browser }) => {
  const errors = [];
  const admin = await newPage(browser, errors);
  await registerSchool(admin, 'Hillview School', 'hillview-school', 'head@hillview.test');

  const add = async (tab, button, fill) => {
    await admin.getByRole('tab', { name: tab, exact: true }).click();
    await admin.getByRole('button', { name: button }).click();
    await fill(dialog(admin));
    await dialog(admin).getByRole('button', { name: 'Save' }).click();
    await expect(dialog(admin)).toHaveCount(0);
  };
  await nav(admin, 'Academics');
  await add('Years', 'Add academic year', async (d) => {
    await d.getByLabel('Name').fill('2026-27');
    await d.getByLabel('Starts').fill('2026-04-01');
    await d.getByLabel('Ends').fill('2027-03-31');
    await d.getByLabel('This is the current year').check();
  });
  await add('Classes', 'Add class', (d) => d.getByLabel('Name').fill('Class 5'));
  await add('Sections', 'Add section', async (d) => {
    await d.getByLabel('Class').selectOption({ label: 'Class 5' });
    await d.getByLabel('Section name').fill('A');
  });

  await nav(admin, 'Teachers and staff');
  await admin.getByRole('button', { name: 'Add teacher' }).click();
  await dialog(admin).getByLabel('Full name').fill('Meena Iyer');
  await dialog(admin).getByLabel('Email').fill('meena@hillview.test');
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  const link = await dialog(admin).getByRole('textbox', { name: 'One time password link' }).inputValue();
  await dialog(admin).getByRole('button', { name: 'Close' }).click();
  await admin.getByRole('tab', { name: 'Assignments' }).click();
  await admin.getByRole('button', { name: 'Add assignment' }).click();
  await dialog(admin).getByLabel('Teacher', { exact: true }).selectOption({ index: 1 });
  await dialog(admin).getByLabel('Academic year').selectOption({ index: 1 });
  await dialog(admin).getByLabel('Class and section').selectOption({ label: 'Class 5 A' });
  await dialog(admin).getByLabel('Class teacher of this section').check();
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('cell', { name: 'Class teacher' })).toBeVisible();

  const teacher = await newPage(browser, errors);
  await activate(teacher, link, 'hillview-school', 'meena@hillview.test');
  const menu = teacher.getByRole('navigation', { name: 'Main' });
  await expect(menu.getByRole('link', { name: 'Students', exact: true })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Admission', exact: true })).toHaveCount(0);

  await nav(teacher, 'Students');
  await expect(teacher.getByText('Student enrollment is not set up for your account')).toBeVisible();
  await nav(teacher, 'Overview');

  // The Admin hands out the Class Teacher role under Users.
  await nav(admin, 'Users');
  await admin.getByRole('row', { name: /Meena Iyer/ }).getByRole('button', { name: 'Edit' }).click();
  await dialog(admin).getByRole('checkbox', { name: /Class Teacher/ }).check();
  await shot(admin, '84-class-teacher-role');
  await dialog(admin).getByRole('button', { name: /Save/ }).click();
  await expect(dialog(admin)).toHaveCount(0);
  await teacher.reload();
  await teacher.getByRole('button', { name: '+ Enroll Student' }).click();
  const form = dialog(teacher);
  await expect(form.getByLabel('Class', { exact: true }).locator('option:checked')).toHaveText('Class 5 A');
  await form.getByLabel('Student full name').fill('Anu Kumar');
  await form.getByLabel('Date of birth').fill('2015-05-02');
  await form.getByLabel('Gender').selectOption('FEMALE');
  await form.getByLabel('Student mobile number').fill('9811111111');
  await form.getByLabel('Parent mobile').fill('9876500001');
  await form.getByLabel('Complete address').fill('12 Lake Road, Pune');
  await form.getByLabel('Student photograph').setInputFiles(jpeg);
  await shot(teacher, '81-enroll-form');
  await form.getByRole('button', { name: 'Enroll' }).click();
  await expect(dialog(teacher).getByText(/Student ID STU-/)).toBeVisible();
  await dialog(teacher).getByRole('link', { name: 'Open student profile' }).click();
  await expect(teacher.getByRole('heading', { name: 'Anu Kumar' })).toBeVisible();
  await expect(teacher.getByText('9811111111')).toBeVisible();
  await expect(teacher.getByAltText('Photograph of Anu Kumar')).toBeVisible();
  await shot(teacher, '82-enrolled-profile');
  await nav(teacher, 'Students');
  await expect(teacher.getByRole('link', { name: 'Anu Kumar' })).toBeVisible();
  await expect(teacher.getByRole('button', { name: '+ Enroll Student' })).toBeVisible();
  await shot(teacher, '85-students-enroll');

  await nav(teacher, 'Admission');
  await expect(teacher.getByRole('heading', { name: 'Students in Class 5 A' })).toBeVisible();
  await expect(teacher.getByRole('button', { name: '+ Enroll Student' })).toBeVisible();
  await expect(teacher.getByRole('link', { name: 'Anu Kumar' })).toBeVisible();
  await shot(teacher, '83-teacher-admission');
  await expect(admin.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admission', exact: true })).toHaveCount(0);

  await nav(admin, 'Students');
  await expect(admin.getByRole('link', { name: 'Anu Kumar' })).toBeVisible();
  expect(errors).toEqual([]);
});
