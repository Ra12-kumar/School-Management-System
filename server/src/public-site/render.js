// Turns the content into complete HTML documents. No script is needed to read any of it.
import { env } from '../config/env.js';
import { BLOG_INDEX, HOME, PAGES, POSTS } from './content.js';

export const escape = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const absolute = (path) => `${env.APP_ORIGIN}${path}`;
// "<" is escaped so that no value can close the script element.
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')}</script>`;

const CSS = `
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;font:1rem/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1e293b;background:#f8fafc}
a{color:#1d4ed8}img{max-width:100%;height:auto;border:1px solid #cbd5e1;border-radius:6px;background:#fff}
.wrap{max-width:64rem;margin:0 auto;padding:0 1rem}header,footer{background:#172554;color:#fff}header a,footer a{color:#fff}
header .wrap{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:center;padding-top:.75rem;padding-bottom:.75rem}
.brand{font-weight:700;margin-right:auto;text-decoration:none}nav ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;list-style:none;margin:0;padding:0}
header nav{width:100%;font-size:.9rem}footer{margin-top:3rem;padding:1.5rem 0;font-size:.9rem}
h1{font-size:clamp(1.6rem,4vw,2.3rem);line-height:1.25;color:#172554;margin:.75rem 0}h2{font-size:1.3rem;color:#172554;margin:2rem 0 .5rem}h3{font-size:1.05rem;margin:1.25rem 0 .25rem}
.crumbs{font-size:.85rem;margin-top:1rem}.crumbs ol{display:flex;gap:.5rem;list-style:none;margin:0;padding:0}.crumbs li+li::before{content:"/";margin-right:.5rem;color:#64748b}
.lead{font-size:1.1rem;max-width:46rem}p,li{max-width:46rem}
.cta{background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:1rem 1.25rem;margin:2rem 0}
.button{display:inline-block;background:#1d4ed8;color:#fff;border-radius:6px;padding:.6rem 1.1rem;margin:.25rem .5rem .25rem 0;text-decoration:none;font-weight:600}
.button.quiet{background:#fff;color:#1d4ed8;border:1px solid #1d4ed8}
figure{margin:1.5rem 0}figcaption{font-size:.85rem;color:#475569}figure.phone img{max-width:18rem}
.consent{position:fixed;inset:auto 0 0 0;background:#fff;border-top:1px solid #94a3b8;padding:.75rem 1rem}
`.replace(/\n/g, '');

const digits = (value) => value.replace(/\D/g, '');

// Enquiry buttons appear only for the contact details that have been set.
const contactable = () => Boolean(env.CONTACT_EMAIL || env.CONTACT_PHONE || env.CONTACT_WHATSAPP);
const demoDetails = encodeURIComponent('School name:\nCity:\nNumber of students:\nContact number:\n');

function cta(subject) {
  const links = [
    env.CONTACT_EMAIL && `<a class="button" href="mailto:${escape(env.CONTACT_EMAIL)}?subject=${encodeURIComponent(`Demo request: ${subject}`)}&amp;body=${demoDetails}">Request a demo</a>`,
    env.CONTACT_WHATSAPP && `<a class="button" href="https://wa.me/${digits(env.CONTACT_WHATSAPP)}?text=${encodeURIComponent(`Enquiry: ${subject}`)}">Enquire on WhatsApp</a>`,
    env.CONTACT_PHONE && `<a class="button quiet" href="tel:${escape(env.CONTACT_PHONE.replace(/\s/g, ''))}">Call ${escape(env.CONTACT_PHONE)}</a>`,
    env.ALLOW_SCHOOL_REGISTRATION && '<a class="button quiet" href="/register">Register your school</a>',
    '<a class="button quiet" href="/login">Sign in</a>',
  ].filter(Boolean);
  // Written out as well, for a visitor whose browser has no mail program set up.
  const written = [env.CONTACT_EMAIL, env.CONTACT_PHONE].filter(Boolean).map(escape).join(' or ');
  return `<aside class="cta" id="demo" aria-label="Get started"><h2>Try it with your school’s own workflow</h2><p>Bring one class, its fee structure and a week of attendance, and see whether it fits how your office works.</p>${links.join('')}${written ? `<p>Demo and enquiries: ${written}</p>` : ''}</aside>`;
}

const list = (items) => `<ul>${items.map((i) => `<li>${escape(i)}</li>`).join('')}</ul>`;
const sections = (all) =>
  all.map((s) => `<section><h2>${escape(s.h2)}</h2>${(s.text ?? []).map((t) => `<p>${escape(t)}</p>`).join('')}${s.list ? list(s.list) : ''}</section>`).join('');

const titleOf = (path) => PAGES.find((p) => p.path === path)?.nav ?? POSTS.find((p) => p.path === path)?.title ?? (path === '/blog' ? 'Blog' : path);
const related = (paths) => `<section><h2>Related reading</h2><ul>${paths.map((p) => `<li><a href="${p}">${escape(titleOf(p))}</a></li>`).join('')}</ul></section>`;

function figure(image, eager) {
  const { width = 1280, height = 800 } = image;
  const loading = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<figure${width < height ? ' class="phone"' : ''}><img src="/media/${image.file}.webp" alt="${escape(image.alt)}" width="${width}" height="${height}" ${loading} decoding="async"><figcaption>${escape(image.alt)}. Screen from a demonstration school with invented data.</figcaption></figure>`;
}

function document({ path, title, description, crumbs, body, data, type = 'website', indexable }) {
  const image = absolute('/media/social.jpg');
  const meta = [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}">`,
    `<link rel="canonical" href="${absolute(path)}">`,
    `<meta name="robots" content="${indexable ? 'index,follow,max-image-preview:large' : 'noindex,nofollow'}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:site_name" content="${escape(env.SITE_NAME)}">`,
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:url" content="${absolute(path)}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:locale" content="en_IN">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escape(title)}">`,
    `<meta name="twitter:description" content="${escape(description)}">`,
    `<meta name="twitter:image" content="${image}">`,
    env.GOOGLE_SITE_VERIFICATION && `<meta name="google-site-verification" content="${escape(env.GOOGLE_SITE_VERIFICATION)}">`,
  ].filter(Boolean);

  const trail = crumbs.length > 1
    ? `<nav class="crumbs" aria-label="Breadcrumb"><ol>${crumbs.map(([name, to], i) => `<li>${i === crumbs.length - 1 ? `<span aria-current="page">${escape(name)}</span>` : `<a href="${to}">${escape(name)}</a>`}</li>`).join('')}</ol></nav>`
    : '';
  const structured = [
    ...data,
    crumbs.length > 1 && {
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map(([name, to], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absolute(to) })),
    },
  ].filter(Boolean);

  const menu = `<ul>${PAGES.slice(1).map((p) => `<li><a href="${p.path}">${escape(p.nav)}</a></li>`).join('')}<li><a href="/blog">Blog</a></li></ul>`;
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${meta.join('\n')}
<link rel="icon" href="/media/logo.svg" type="image/svg+xml">
<style>${CSS}</style>
${structured.map(jsonLd).join('\n')}
</head>
<body>
<header><div class="wrap"><a class="brand" href="${HOME}">${escape(env.SITE_NAME)}</a>${contactable() ? '<a href="#demo">Request a demo</a>' : ''}<a href="/login">Sign in</a><nav aria-label="Features">${menu}</nav></div></header>
<main class="wrap">
${trail}
${body}
</main>
<footer><div class="wrap"><nav aria-label="Footer"><ul><li><a href="${HOME}">School Management Software</a></li>${PAGES.slice(1).map((p) => `<li><a href="${p.path}">${escape(p.nav)}</a></li>`).join('')}<li><a href="/blog">Blog</a></li><li><a href="/legal/privacy">Privacy</a></li><li><a href="/legal/terms">Terms</a></li></ul></nav></div></footer>
${env.GA_MEASUREMENT_ID ? `<script src="/site/analytics.js" data-id="${env.GA_MEASUREMENT_ID}" defer></script>` : ''}
</body>
</html>`;
}

const organization = () => ({ '@type': 'Organization', name: env.SITE_NAME, url: absolute(HOME), logo: absolute('/media/logo.svg'),
  ...((env.CONTACT_EMAIL || env.CONTACT_PHONE) && {
    contactPoint: { '@type': 'ContactPoint', contactType: 'sales', areaServed: 'IN', email: env.CONTACT_EMAIL || undefined, telephone: env.CONTACT_PHONE || undefined },
  }),
});

export function renderPage(page, indexable) {
  const home = page.path === HOME;
  const software = {
    '@type': 'SoftwareApplication',
    name: env.SITE_NAME,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web browser',
    url: absolute(page.path),
    description: page.description,
    publisher: organization(),
  };
  const faq = {
    '@type': 'FAQPage',
    mainEntity: page.faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  const body = [
    `<h1>${escape(page.h1)}</h1><p class="lead">${escape(page.intro)}</p>`,
    figure(page.image, true),
    sections(page.sections),
    `<section><h2>Frequently asked questions</h2>${page.faqs.map(([q, a]) => `<h3>${escape(q)}</h3><p>${escape(a)}</p>`).join('')}</section>`,
    cta(page.nav),
    related(page.related),
  ].join('\n');
  return document({
    ...page,
    indexable,
    body,
    crumbs: home ? [['School Management Software', HOME]] : [['Home', HOME], [page.nav, page.path]],
    data: [home && organization(), software, faq].filter(Boolean),
  });
}

export function renderPost(post, indexable) {
  const body = [
    `<article><h1>${escape(post.title)}</h1><p><time datetime="${post.date}">${new Date(post.date).toLocaleDateString('en-IN', { dateStyle: 'long', timeZone: 'UTC' })}</time></p><p class="lead">${escape(post.intro)}</p>`,
    sections(post.sections),
    '</article>',
    related(post.related),
    cta(post.title),
  ].join('\n');
  return document({
    ...post,
    indexable,
    type: 'article',
    body,
    crumbs: [['Home', HOME], ['Blog', '/blog'], [post.title, post.path]],
    data: [{ '@type': 'BlogPosting', headline: post.title, description: post.description, datePublished: post.date, mainEntityOfPage: absolute(post.path), author: organization(), publisher: organization() }],
  });
}

export function renderBlog(indexable) {
  const body = `<h1>${escape(BLOG_INDEX.h1)}</h1>${POSTS.map((p) => `<article><h2><a href="${p.path}">${escape(p.title)}</a></h2><p>${escape(p.description)}</p></article>`).join('')}${cta(BLOG_INDEX.h1)}`;
  return document({ ...BLOG_INDEX, indexable, body, crumbs: [['Home', HOME], ['Blog', '/blog']], data: [] });
}
