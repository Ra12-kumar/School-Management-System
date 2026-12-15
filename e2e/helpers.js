import { expect } from '@playwright/test';

export const PASSWORD = 'correct horse battery';
export const shot = (page, name) => page.screenshot({ path: `${process.env.SHOT_DIR ?? 'test-results/shots'}/${name}.png`, fullPage: true });

let address = 0;
// Each context gets its own client address so tests do not share rate limits.
export async function newPage(browser, errors, viewport = { width: 1366, height: 850 }) {
  const context = await browser.newContext({ viewport, extraHTTPHeaders: { 'X-Forwarded-For': `198.51.100.${++address}` }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // The browser logs the expected 401 before a session exists.
    if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text());
  });
  return page;
}

export async function registerSchool(page, name, code, email) {
  await page.goto('/register');
  await page.getByLabel('School name').fill(name);
  await page.getByLabel('School code').fill(code);
  await page.getByLabel('Your full name').fill(`${name} Admin`);
  await page.getByLabel('Your email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create school' }).click();
  await expect(page.getByRole('heading', { name: `Welcome, ${name} Admin` })).toBeVisible();
}

export async function activate(page, link, code, email) {
  await page.goto(link);
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByLabel('Repeat password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password is set')).toBeVisible();
  await page.getByRole('link', { name: 'Go to sign in' }).click();
  await page.getByLabel('School code').fill(code);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export const nav = (page, name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
export const dialog = (page) => page.getByRole('dialog');
