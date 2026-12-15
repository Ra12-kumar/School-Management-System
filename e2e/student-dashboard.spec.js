import { expect, test } from '@playwright/test';
import { activate, dialog, nav, newPage, registerSchool, shot } from './helpers.js';

test('class teacher creates a student sign in; teacher list shows class and subjects', async ({ browser }) => {
  test.setTimeout(120_000);
  const errors = [];
  const admin = await newPage(browser, errors);
  await registerSchool(admin, 'Oakfield School', 'oakfield-school', 'head@oakfield.test');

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
  for (const [code, name] of [['MAT', 'Maths'], ['SCI', 'Science']]) {
    await add('Subjects', 'Add subject', async (d) => {
      await d.getByLabel('Code').fill(code);
      await d.getByLabel('Name').fill(name);
    });
  }

  await nav(admin, 'Teachers and staff');
  await admin.getByRole('button', { name: 'Add teacher' }).click();
  await dialog(admin).getByLabel('Full name').fill('Meena Iyer');
  await dialog(admin).getByLabel('Email').fill('meena@oakfield.test');
  await dialog(admin).getByLabel('Subject specialisation').selectOption({ label: 'Maths (MAT)' });
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  const link = await dialog(admin).getByRole('textbox', { name: 'One time password link' }).inputValue();
  await dialog(admin).getByRole('button', { name: 'Close' }).click();
  await admin.getByRole('button', { name: 'Subjects', exact: true }).click();
  await dialog(admin).getByLabel('Science (SCI)').check();
  await dialog(admin).getByRole('button', { name: 'Save subjects' }).click();
  await expect(admin.getByRole('cell', { name: 'Maths, Science' })).toBeVisible();

  await admin.getByRole('tab', { name: 'Assignments' }).click();
  await admin.getByRole('button', { name: 'Add assignment' }).click();
  await dialog(admin).getByLabel('Teacher', { exact: true }).selectOption({ index: 1 });
  await dialog(admin).getByLabel('Academic year').selectOption({ index: 1 });
  await dialog(admin).getByLabel('Class and section').selectOption({ label: 'Class 5 A' });
  await dialog(admin).getByLabel('Class teacher of this section').check();
  await dialog(admin).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(admin)).toHaveCount(0);
  await admin.getByRole('tab', { name: 'Teachers', exact: true }).click();
  await expect(admin.getByRole('cell', { name: 'Class 5 A' })).toBeVisible();
  await shot(admin, '90-teacher-columns');

  await nav(admin, 'Users');
  await admin.getByRole('row', { name: /Meena Iyer/ }).getByRole('button', { name: 'Edit' }).click();
  await dialog(admin).getByRole('checkbox', { name: /Class Teacher/ }).check();
  await dialog(admin).getByRole('button', { name: /Save/ }).click();
  await expect(dialog(admin)).toHaveCount(0);

  const teacher = await newPage(browser, errors);
  await activate(teacher, link, 'oakfield-school', 'meena@oakfield.test');
  await teacher.getByRole('button', { name: '+ Enroll Student' }).click();
  const form = dialog(teacher);
  await form.getByLabel('Student full name').fill('Anu Kumar');
  await form.getByLabel('Date of birth').fill('2015-05-02');
  await form.getByLabel('Gender').selectOption('FEMALE');
  await form.getByLabel('Student email address').fill('anu@oakfield.test');
  await form.getByLabel('Parent mobile').fill('9876500001');
  await form.getByLabel('Complete address').fill('12 Lake Road, Pune');
  await form.getByRole('button', { name: 'Enroll' }).click();
  const studentLink = await dialog(teacher).getByRole('textbox', { name: 'One time password link' }).inputValue();
  await dialog(teacher).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(teacher).getByText(/Student ID STU-/)).toBeVisible();

  const student = await newPage(browser, errors);
  await activate(student, studentLink, 'oakfield-school', 'anu@oakfield.test');
  await expect(student.getByText('Today’s classes')).toBeVisible();
  await expect(student.getByText('Meena Iyer')).toBeVisible();
  await expect(student.getByText('Class 5 A')).toBeVisible();
  await shot(student, '91-student-dashboard');
  await dialog(teacher).getByRole("button", { name: "Close" }).last().click();
  await expect(dialog(teacher)).toHaveCount(0);
  for (const [who, page] of [["teacher", teacher], ["admin", admin]]) {
    await nav(page, "Send message");
    await expect(page.getByRole("cell", { name: "Anu Kumar", exact: true })).toBeVisible();
    const whatsapp = page.getByRole("link", { name: "WhatsApp" });
    await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/919876500001\?text=Dear%20parent/);
    await shot(page, `92-send-message-${who}`);
  }
  await expect(student.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Send message" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
