# SEO report

Date: 14 December 2026. Everything below was checked on a local machine. The site has not been deployed to a public domain, nothing has been submitted to Google, and no ranking, indexing or PageSpeed score is claimed.

## 1. Audit before the work

| Area | Finding |
|---|---|
| Public pages | None. The app was a client rendered React app made only of private screens |
| Metadata | One `<title>`, no description, canonical, Open Graph or Twitter tags |
| Crawling | No robots.txt, sitemap or structured data |
| Status codes | Every unknown address answered 200 (soft 404) |
| Indexing | No `noindex` on login or private screens |
| Already in place | Private data needs a signed in request, HTTPS headers (helmet), hashed build files, lazy loaded app screens |

## 2. Files

New:

| File | Purpose |
|---|---|
| `server/src/public-site/content.js` | All public wording, keywords and metadata |
| `server/src/public-site/render.js` | Server rendered HTML, metadata, structured data |
| `server/src/public-site/routes.js` | Public routes, sitemap, robots.txt, redirects, 404 rules |
| `server/src/public-site/media/` | Logo, six WebP screenshots, social preview image |
| `server/tests/seo.test.js` | Automated SEO checks |
| `e2e/site-screenshots.js` | Remakes the screenshots from an invented school |
| `docs/SEO.md` | This report |

Changed:

| File | Change |
|---|---|
| `server/src/app.js` | Serves the public site, `noindex` on API and app screens, 404 for unknown addresses |
| `server/src/config/env.js`, `.env.example`, `render.yaml` | Public site settings |
| `client/index.html` | `noindex, nofollow` |
| `client/vite.config.js` | Sends public addresses to the API in development |
| `server/tests/testEnv.js` | Keeps `.env` website settings out of tests |
| `e2e/phase7.spec.js` | Expects the new 404 status and the Class subjects tab |
| `client/src/pages/admin/Academics.jsx` | "Class subjects" tab restored, so the advertised timetable, homework and examination features can be set up |
| `docs/DEPLOYMENT.md` | Points to this report |

No database, login, role, permission or business logic change. No app screen was redesigned; the one screen change is the restored Academics tab.

## 3. What was done

- **Server rendered pages.** The public pages are complete HTML from Express, readable without JavaScript. The private app stays a React app.
- **Metadata.** Unique title, description, heading and canonical on each page, plus Open Graph and Twitter tags.
- **Structured data.** Organization, SoftwareApplication, FAQPage, BreadcrumbList and BlogPosting. No ratings, reviews or prices were invented.
- **Addresses.** 301 for capitals and trailing slashes, a real 404 for unknown addresses, and an optional single step redirect to the HTTPS preferred domain (`CANONICAL_REDIRECT`).
- **Indexing.** API replies and app screens send `X-Robots-Tag: noindex`. robots.txt blocks `/api/` only, so crawlers can read the `noindex` on app pages and load styles.
- **Speed.** No script on public pages (unless analytics is configured), inline CSS, gzip, WebP images with fixed dimensions, lazy loading below the first image, cache headers.
- **Content.** Seven landing pages with FAQs and internal links, three blog articles. Only features that exist are described, and the pages state what the software does not do (no mobile app, biometrics, offline mode, CBSE affiliation or custom report card layout).
- **Enquiries.** Each page has "Request a demo" (an email with the school's details to fill in), call and sign in links, and shows the address and number as text. There is no web enquiry form: one would need a new API and database table. A WhatsApp button uses `CONTACT_WHATSAPP`. The Organization data carries the same contact details.
- **Analytics.** Google Analytics 4 is wired in, loads only after the visitor agrees, and is off until `GA_MEASUREMENT_ID` is set.

## 4. Keyword mapping

| Page | Title | Target keywords |
|---|---|---|
| `/school-management-software` | School Management Software for Indian Schools | School Management System, School Management Software, Online School Management System, School Administration Software, School Management Software for Private Schools |
| `/school-erp-software` | School ERP Software in India: Cloud Based School ERP | School ERP Software (in India), Cloud Based School ERP, Best and Affordable School ERP Software, CBSE School ERP Software |
| `/student-management-system` | Student Information Management System for Schools | Student Information Management System, School Admission Management Software |
| `/fee-management-system` | School Fee Management Software with Receipts | School Fee Management Software |
| `/attendance-management-system` | Student Attendance Management Software for Schools | Student Attendance Management Software |
| `/examination-management-system` | School Examination, Result and Report Card Software | School Examination Management, Online School Result Management, Report Card Generation |
| `/parent-portal` | School Parent Portal: Attendance, Fees, Results | School Parent Portal |

Timetable, homework, teacher management and payroll have their own headings on the ERP page instead of thin separate pages. **Transport and library management are not targeted**: the application has neither.

"Best" and "affordable" appear only as honest questions and answers, because there is no published price or evidence to claim either.

**Location keywords.** Only "India" is targeted. No city or state pages were created, because there is no local information to put in them and near identical pages can harm ranking. Add one when you have something real for that place, such as an office address, on site training, or a school that agrees to be named.

Blog articles support these pages rather than competing for the same words. No search volume or difficulty data was used.

| Article | Supports |
|---|---|
| `/blog/moving-admission-records-from-registers` | Student management |
| `/blog/following-up-school-fee-dues` | Fee management |
| `/blog/what-to-record-in-daily-attendance` | Attendance |

## 5. New landing pages

The seven pages in the table above, plus `/blog` and the three articles: 11 addresses in the sitemap.

To edit wording, change `content.js` and its `updated` date (used by the sitemap), then run `npm test`.

## 6. Test results

| Check | Result |
|---|---|
| Server tests (`npm test`) | 184 of 184 pass, 13 of them SEO. One earlier run had 4 test files fail to start; the cause was not captured and the rerun passed |
| Browser journeys (`npx playwright test`) | 10 of 10 pass. In one earlier run the marks submission step timed out, then passed alone and in the next full run |
| Metadata, canonicals, sitemap, robots.txt | Pass |
| Structured data | Valid JSON with expected types. **Not** run through Google's Rich Results Test |
| Internal links and images | No broken ones |
| Status codes and redirects | 200, 301 and 404 as designed. HTTPS redirect tested with simulated headers only |
| Private screens and API | `noindex` confirmed |
| Mobile (390 px), 11 pages | No sideways scrolling |
| Accessibility (axe), 11 pages, mobile and desktop | No violations found |

Local measurements, Edge on this machine with no network delay. These are **not** Core Web Vitals field data or a PageSpeed score.

| Measure | Range over 11 pages |
|---|---|
| Largest Contentful Paint | 0.15 to 0.59 s |
| Cumulative Layout Shift | 0 |
| Page weight | 2 to 62 KB |

Interaction to Next Paint was not measured.

## 7. Remaining issues

Needed from you:

1. **Domain and hosting.** Set `APP_ORIGIN` to the final `https://` address. Canonicals and the sitemap are built from it.
2. **Contact details in production.** Email, phone and WhatsApp are set in the local `.env`. Enter them again in the hosting dashboard. A published address will attract some spam, so a business address may be better.
3. **Business name.** Set `SITE_NAME`; the default is "School Management", which is too generic to be found by name.
4. **Home address.** `/` is still the private app and is not indexed; the public home is `/school-management-software`. Making `/` the marketing home means moving the dashboard to another address such as `/app`, which changes sign in redirects and existing bookmarks.
5. **Legal pages.** They still contain "[to be completed]" text, so they stay out of search. Schools and Google will expect finished ones.
6. **Registration.** "Register your school" lets any visitor create a workspace. Set `ALLOW_SCHOOL_REGISTRATION=false` if you want enquiries only.

Smaller:

- Screenshots are one size; a smaller version for phones could be added.
- SoftwareApplication rich results also need real price or rating data, and Google shows FAQ rich results for few sites.
- Ranking will depend on the domain, links from other sites and continued original content, none of which code provides.

## 8. Google setup, after deployment

1. Deploy with `APP_ORIGIN`, `CANONICAL_REDIRECT=true`, `SITE_NAME` and the contact settings.
2. Open `https://YOUR-DOMAIN/robots.txt` and `/sitemap.xml` and check they show your domain.
3. In [Search Console](https://search.google.com/search-console), add a property:
   - **Domain property** (preferred): add the TXT record Google gives you at your DNS provider.
   - **URL prefix**: choose "HTML tag", put only the `content` value in `GOOGLE_SITE_VERIFICATION`, redeploy, then press Verify.
4. Under **Sitemaps**, submit `sitemap.xml`.
5. Use **URL Inspection** on `/school-management-software` and request indexing.
6. Test a landing page and an article in the [Rich Results Test](https://search.google.com/test/rich-results).
7. Run [PageSpeed Insights](https://pagespeed.web.dev) for mobile and desktop.
8. For analytics, create a GA4 web stream, set `GA_MEASUREMENT_ID=G-...`, redeploy, press "Allow" on the site and check the Realtime report. Update the privacy and cookie wording to mention it first.
9. After a few weeks, review **Pages** and **Performance** in Search Console and improve pages from the queries you actually receive.

On a test or staging server set `SITE_INDEXING=false`.
