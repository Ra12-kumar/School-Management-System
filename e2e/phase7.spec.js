import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { nav, newPage, registerSchool, shot } from './helpers.js';

const PAGES = ['Overview', 'Messages', 'Calendar', 'Admissions', 'Students', 'Academics', 'Attendance', 'Examinations', 'Fees', 'Payroll', 'My account'];

test('hidden sections, and an automated accessibility pass over the main screens', async ({ browser }) => {
  test.setTimeout(150_000);
  const errors = [];
  const page = await newPage(browser, errors);
  const violations = [];
  const scan = async (name) => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    for (const v of result.violations) violations.push(`${name}: ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`);
  };

  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await scan('Sign in');
  await registerSchool(page, 'Willow School', 'willow-school', 'head@willow.test');

  for (const name of PAGES) {
    await nav(page, name);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"], .skeleton')).toHaveCount(0);
    await scan(name);
  }

  const links = page.getByRole('navigation', { name: 'Main' });
  for (const name of ['Gallery', 'Parents', 'Homework', 'Communication', 'Scheduled jobs']) {
    await expect(links.getByRole('link', { name, exact: true })).toHaveCount(0);
  }
  await nav(page, 'Academics');
  await expect(page.getByRole('tab', { name: 'Subjects', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Class subjects' })).toBeVisible();
  await nav(page, 'Overview');
  await expect(page.getByText('Parent', { exact: true })).toHaveCount(0);
  // An old bookmark of a hidden screen shows no screen.
  errors.length = 0;
  expect((await page.goto('/jobs')).status()).toBe(404);
  await expect(page.getByRole('button', { name: 'Run now' })).toHaveCount(0);
  await shot(page, '70-hidden');

  expect(violations).toEqual([]);
  // The browser reports the deliberate 404 above.
  expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
});
