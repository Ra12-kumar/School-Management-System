// The public website: landing pages, blog, sitemap and robots.txt, plus the rules that keep
// the application itself out of search results.
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { BLOG_INDEX, PAGES, POSTS } from './content.js';
import { absolute, escape, renderBlog, renderPage, renderPost } from './render.js';

const media = fileURLToPath(new URL('./media', import.meta.url));

// Every address the web app has a screen for. Anything else is answered with 404.
// server/tests/seo.test.js compares this with the app's routes.
const ID = '[^/]+';
const APP_ROUTES = [
  '', 'login', 'register', 'forgot-password', 'set-password', `legal/${ID}`, 'messages', 'calendar', 'account', 'send-message',
  'school', 'users', 'roles', 'audit-log', 'admissions', `admissions/${ID}`, 'students', `students/${ID}`, `students/${ID}/fees`,
  `students/${ID}/progress`, 'class-admissions', 'people', 'fees', 'payroll', 'payslips', 'attendance', 'timetables', 'my-timetable',
  'exams', `exams/${ID}`, `exams/${ID}/sheets/${ID}/${ID}`, 'seating', `seating/${ID}`, 'homework', 'academics', 'locations',
].map((pattern) => new RegExp(`^/${pattern}/?$`));
export const isAppPath = (path) => APP_ROUTES.some((route) => route.test(path));

const publicPaths = new Set([...PAGES.map((p) => p.path), BLOG_INDEX.path, ...POSTS.map((p) => p.path)]);

export function sitemap() {
  const entries = [...PAGES, { path: BLOG_INDEX.path, updated: POSTS[0].date }, ...POSTS.map((p) => ({ path: p.path, updated: p.date }))];
  const urls = entries.map((e) => `<url><loc>${escape(absolute(e.path))}</loc><lastmod>${e.updated}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

// Private pages are not disallowed here: a crawler has to fetch them to read their noindex.
export const robots = () => `User-agent: *\nDisallow: /api/\nAllow: /\n${env.SITE_INDEXING ? `\nSitemap: ${absolute('/sitemap.xml')}\n` : ''}`;

// Loads Google Analytics only after the visitor agrees, and only on the public pages.
const ANALYTICS = `(()=>{const id=document.currentScript.dataset.id;const load=()=>{const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+id;document.head.append(s);window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments)}gtag('js',new Date());gtag('config',id)};
let choice=null;try{choice=localStorage.getItem('analytics-consent')}catch{}
if(choice==='yes')return load();if(choice==='no')return;
const box=document.createElement('div');box.className='consent';box.setAttribute('role','region');box.setAttribute('aria-label','Analytics consent');box.textContent='May we measure visits to this website with Google Analytics? ';
for(const [label,value] of [['Allow','yes'],['No thanks','no']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.marginRight='.5rem';b.onclick=()=>{try{localStorage.setItem('analytics-consent',value)}catch{}box.remove();if(value==='yes')load()};box.append(b)}
document.body.append(box)})();`;

const csp = () => {
  const google = env.GA_MEASUREMENT_ID ? ' https://www.googletagmanager.com' : '';
  const collect = env.GA_MEASUREMENT_ID ? ' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com' : '';
  return `default-src 'self'; script-src 'self'${google}; style-src 'unsafe-inline'; img-src 'self' data:${collect}; connect-src 'self'${collect}; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'`;
};

export const publicSite = Router();

// One address for each page: the chosen host over HTTPS. Off unless the deployment asks for it.
publicSite.use((req, res, next) => {
  if (!env.CANONICAL_REDIRECT || !['GET', 'HEAD'].includes(req.method) || /^\/(api|health|socket\.io)(\/|$)/.test(req.path)) return next();
  const wanted = new URL(env.APP_ORIGIN);
  const secure = wanted.protocol !== 'https:' || req.secure;
  if (secure && req.get('host') === wanted.host) return next();
  return res.redirect(301, `${wanted.origin}${req.originalUrl}`);
});

// Capitals and a trailing slash lead to the one real address, in a single step.
publicSite.use((req, res, next) => {
  const tidy = req.path.toLowerCase().replace(/\/+$/, '');
  if (tidy === req.path || !publicPaths.has(tidy)) return next();
  return res.redirect(301, `${tidy}${req.originalUrl.slice(req.path.length)}`);
});

const squeeze = compression();
const page = (render) => [
  squeeze,
  (_req, res) => {
    res.set({ 'Content-Security-Policy': csp(), 'Cache-Control': 'public, max-age=600' });
    if (!env.SITE_INDEXING) res.set('X-Robots-Tag', 'noindex, nofollow');
    res.type('html').send(render(env.SITE_INDEXING));
  },
];

const exact = Router({ strict: true, caseSensitive: true });
for (const p of PAGES) exact.get(p.path, page((indexable) => renderPage(p, indexable)));
exact.get(BLOG_INDEX.path, page(renderBlog));
for (const p of POSTS) exact.get(p.path, page((indexable) => renderPost(p, indexable)));
publicSite.use(exact);

// Browsers ask for this on every screen of the app, whether or not a page names an icon.
publicSite.get('/favicon.ico', (_req, res) => res.redirect(301, '/media/logo.svg'));
publicSite.get('/robots.txt', (_req, res) => res.type('text/plain').send(robots()));
publicSite.get('/sitemap.xml', squeeze, (_req, res) => res.type('application/xml').send(sitemap()));
publicSite.get('/site/analytics.js', (_req, res) => res.type('text/javascript').set('Cache-Control', 'public, max-age=3600').send(ANALYTICS));
// File names have no hash, so a week and not for ever.
publicSite.use('/media', express.static(media, { maxAge: '7d', index: false }), (_req, res) => res.sendStatus(404));
