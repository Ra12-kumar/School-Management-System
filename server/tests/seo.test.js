// The public website: what a search engine receives, and what it must never index.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BLOG_INDEX, PAGES, POSTS } from '../src/public-site/content.js';
import { isAppPath, sitemap } from '../src/public-site/routes.js';

const paths = [...PAGES.map((p) => p.path), BLOG_INDEX.path, ...POSTS.map((p) => p.path)];
const built = existsSync(fileURLToPath(new URL('../../client/dist/index.html', import.meta.url)));
const get = (path) => request(app).get(path);

const html = new Map();
const read = async (path) => {
  if (!html.has(path)) html.set(path, (await get(path).expect(200).expect('content-type', /text\/html/)).text);
  return html.get(path);
};
const one = (text, pattern) => {
  const found = [...text.matchAll(pattern)].map((m) => m[1]);
  expect(found, String(pattern)).toHaveLength(1);
  return found[0];
};
const structured = (text) => [...text.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));

const original = { ...env };
afterEach(() => Object.assign(env, original));

describe('public pages', () => {
  it('has one title, description, heading and canonical on every page, all unique', async () => {
    const seen = { title: new Set(), description: new Set(), h1: new Set() };
    for (const path of paths) {
      const text = await read(path);
      const title = one(text, /<title>([^<]*)<\/title>/g);
      const description = one(text, /<meta name="description" content="([^"]*)">/g);
      seen.title.add(title);
      seen.description.add(description);
      seen.h1.add(one(text, /<h1>([^<]*)<\/h1>/g));
      expect(title.length, `title of ${path}`).toBeLessThanOrEqual(65);
      expect(description.length, `description of ${path}`).toBeGreaterThanOrEqual(70);
      expect(description.length, `description of ${path}`).toBeLessThanOrEqual(165);
      expect(one(text, /<link rel="canonical" href="([^"]*)">/g)).toBe(`${env.APP_ORIGIN}${path}`);
      expect(one(text, /<meta name="robots" content="([^"]*)">/g)).toMatch(/^index,follow/);
      expect(one(text, /<meta property="og:url" content="([^"]*)">/g)).toBe(`${env.APP_ORIGIN}${path}`);
      for (const tag of ['og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:title', 'twitter:image']) expect(text).toContain(`"${tag}" content="`);
    }
    for (const values of Object.values(seen)) expect(values.size).toBe(paths.length);
  });

  it('carries valid structured data', async () => {
    for (const path of paths) {
      const items = structured(await read(path));
      for (const item of items) expect(item['@context']).toBe('https://schema.org');
      const types = items.map((i) => i['@type']);
      if (path !== PAGES[0].path) expect(types).toContain('BreadcrumbList');
      if (PAGES.some((p) => p.path === path)) expect(types).toEqual(expect.arrayContaining(['SoftwareApplication', 'FAQPage']));
      if (POSTS.some((p) => p.path === path)) expect(types).toContain('BlogPosting');
    }
    expect(structured(await read(PAGES[0].path)).map((i) => i['@type'])).toContain('Organization');
    // No ratings, reviews or prices have been made up.
    expect(await read(PAGES[0].path)).not.toMatch(/aggregateRating|"review"|"offers"/);
  });

  it('has no broken internal link or image', async () => {
    const targets = new Set();
    for (const path of paths) {
      const text = await read(path);
      for (const m of text.matchAll(/(?:href|src)="(\/[^"]*)"/g)) targets.add(m[1]);
      for (const m of text.matchAll(/<img [^>]*>/g)) expect(m[0]).toMatch(/alt="[^"]+".*width="\d+".*height="\d+"/);
    }
    for (const target of targets) {
      // Screens of the web app are served from the built files.
      if (isAppPath(target)) continue;
      await get(target).expect(200);
    }
    await get('/media/social.jpg').expect(200).expect('content-type', /jpeg/);
    await get('/media/nothing.webp').expect(404);
  });

  it('shows enquiry links only for the contact details that are set', async () => {
    Object.assign(env, { CONTACT_EMAIL: undefined, CONTACT_PHONE: undefined, CONTACT_WHATSAPP: undefined });
    expect((await get(PAGES[0].path)).text).not.toMatch(/mailto:|wa\.me|tel:/);
    Object.assign(env, { CONTACT_EMAIL: 'sales@school.example', CONTACT_PHONE: '+91 90000 00000', CONTACT_WHATSAPP: '+91 90000 00000' });
    const text = (await get(PAGES[0].path)).text;
    expect(text).toContain('href="mailto:sales@school.example?subject=Demo%20request');
    expect(text).toContain('<a href="#demo">Request a demo</a>');
    expect(text).toContain('id="demo"');
    expect(text).toContain('href="https://wa.me/919000000000?text=');
    expect(text).toContain('href="tel:+919000000000"');
  });

  it('loads no third party script unless analytics is configured', async () => {
    env.GA_MEASUREMENT_ID = undefined;
    const off = await get(PAGES[0].path);
    expect(off.text).not.toContain('<script src=');
    expect(off.headers['content-security-policy']).not.toContain('google');
    env.GA_MEASUREMENT_ID = 'G-TEST123';
    const on = await get(PAGES[0].path);
    expect(on.text).toContain('<script src="/site/analytics.js" data-id="G-TEST123" defer>');
    expect(on.headers['content-security-policy']).toContain('https://www.googletagmanager.com');
  });
});

describe('sitemap and robots.txt', () => {
  it('lists every public page once, and each one answers', async () => {
    const res = await get('/sitemap.xml').expect(200).expect('content-type', /xml/);
    expect(res.text).toBe(sitemap());
    expect(res.text).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
    const listed = [...res.text.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual(paths.map((p) => `${env.APP_ORIGIN}${p}`).sort());
    expect([...res.text.matchAll(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)]).toHaveLength(paths.length);
  });

  it('lets crawlers read pages and styles, and keeps them out of the API', async () => {
    const { text } = await get('/robots.txt').expect(200).expect('content-type', /text\/plain/);
    expect(text).toBe(`User-agent: *\nDisallow: /api/\nAllow: /\n\nSitemap: ${env.APP_ORIGIN}/sitemap.xml\n`);
  });

  it('can switch indexing off for a test server', async () => {
    env.SITE_INDEXING = false;
    const res = await get(PAGES[0].path).expect(200);
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.text).toContain('<meta name="robots" content="noindex,nofollow">');
    expect((await get('/robots.txt')).text).not.toContain('Sitemap');
  });
});

describe('addresses', () => {
  it('sends capitals and a trailing slash to the one address in a single step', async () => {
    for (const [from, to] of [['/School-ERP-Software', '/school-erp-software'], ['/parent-portal/', '/parent-portal'], ['/BLOG/?utm_source=x', '/blog?utm_source=x']]) {
      await get(from).expect(301).expect('location', to);
    }
  });

  it('sends other hosts and plain HTTP to the chosen address when asked to', async () => {
    Object.assign(env, { CANONICAL_REDIRECT: true, APP_ORIGIN: 'https://school.example' });
    await get('/blog?a=1').set('Host', 'www.school.example').set('X-Forwarded-Proto', 'https').expect(301).expect('location', 'https://school.example/blog?a=1');
    await get('/blog').set('Host', 'school.example').expect(301).expect('location', 'https://school.example/blog');
    await get('/blog').set('Host', 'school.example').set('X-Forwarded-Proto', 'https').expect(200);
    // Health checks come by the server's own address and must not be redirected.
    await get('/health').set('Host', '10.0.0.1').expect(200);
  });

  it('knows every screen of the web app', () => {
    const source = readFileSync(new URL('../../client/src/routes/AppRoutes.jsx', import.meta.url), 'utf8');
    const screens = [...source.matchAll(/path="(\/[^"]*)"|\['(\/[^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(screens.length).toBeGreaterThan(30);
    for (const screen of screens) expect(isAppPath(screen.replace(/:\w+/g, 'abc')), screen).toBe(true);
    for (const missing of ['/nothing', '/gallery', '/students/1/2/3', '/wp-admin']) expect(isAppPath(missing), missing).toBe(false);
  });
});

describe('private areas', () => {
  it('marks every API reply as not to be indexed', async () => {
    const res = await get('/api/v1/students').expect(401);
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  it.skipIf(!built)('serves app screens as noindex, and unknown addresses as 404', async () => {
    for (const path of ['/', '/login', '/students', '/students/abc/fees', '/legal/privacy']) {
      const res = await get(path).expect(200);
      expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(res.text).toContain('<meta name="robots" content="noindex, nofollow"');
    }
    const lost = await get('/no-such-page').expect(404);
    expect(lost.headers['x-robots-tag']).toBe('noindex, nofollow');
  });
});
