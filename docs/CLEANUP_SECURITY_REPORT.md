# Cleanup, security, performance and demo data report

Date: 14 December 2026

## 1. Hidden sections

| Request | What changed | Still in place |
|---|---|---|
| Gallery | Removed from navigation and routes | API, table, stored files, page file |
| Parents | Removed from navigation and routes; "Parent" row removed from the Overview user counts | Parent sign in and portal, API, tables |
| Communication | Removed from navigation and routes | Messages inbox and announcements, API, sending |
| Scheduled jobs | Removed from navigation and routes | API, worker, job history |
| Homework (Admin) | Hidden for anyone who manages payroll (the Admin) | Teachers keep it |
| Class subjects | Tab removed from Academics | API, table, existing links |

No table or API was deleted. To bring a screen back, restore its line in `client/src/routes/navigation.js` and `AppRoutes.jsx`.

### What you can no longer do from the screens
- **Link a new subject to a class.** Timetables, examinations, homework and subject teaching assignments refuse a subject that is not linked to the class. Existing links keep working. If you still need to add subjects to classes, restore the "Class subjects" tab.
- Create or link parent accounts, other than the one offered when an admission is enrolled.
- Edit message templates, approve held messages or view the send history. The "send report" and "send reminder" buttons still send.
- View job history or run a job by hand. Scheduled runs need the worker process (`npm run worker`).

## 2. Demo data

A separate school, so demo records cannot mix with real ones.

| | Demo school | Your school (unchanged) |
|---|---|---|
| School code | `demo-12345` | `12345` |
| Name | DEMO: Public School Darbhanga | Public School Darbhanga |
| Classes / sections | 10 / 13 | 10 / 5 |
| Students | 102 | 3 |
| Teachers | 13 | 8 |

- Students by class: 1: 6, 2: 8, 3: 6, 4: 16, 5: 7, 6: 10, 7: 8, 8: 6, 9: 9, 10: 26.
- Classes that have no section in your school have a section A in the demo school only.
- Every section has a class teacher. Students have `DEMO-STU-` and `DEMO-ADM-` numbers, a placeholder phone and five days of attendance. There are no demo fees or examinations.
- Sign in with school code `demo-12345` as `admin@demo.example` or `teacher1@demo.example`. The password is in `.env.demo` in the project folder (not committed).
- The demo figures appear only after signing in to the demo school.
- Remove it, from the `server` folder: `node scripts/demo-data.js 12345 --remove`. Removal was tested on the test database, not on your live database.

## 3. Security

### Fixed, each with a test in `server/tests/hardening.test.js`
| Issue | Fix |
|---|---|
| Adding spaces to the school code or email started a new sign in allowance (the 5 failure account lock still applied) | The key is trimmed and lower cased |
| Database errors could write query values, such as names and phone numbers, to the log | Only error type, code and location are logged |
| Photo upload read the file before checking that the person may upload at all | `students.read` is required first |
| Fonts and styles could load from any HTTPS site; device features not restricted | Limited to this server; camera, microphone and location switched off |

### Checked
- Teacher, student, parent and staff accounts are refused on every administrator list tested, and requests without a session are refused.
- Class teachers see and enrol only their own class.
- No raw HTML rendering, `eval` or unsafe SQL was found in the source. The browser stores only the school code.
- Passwords use Argon2id; webhooks verify signatures.

### Still open
- Every signed in role can read the school profile, campuses, rooms, the lists of years, classes, sections and subjects, and events. The gallery API still answers although its screen is hidden.
- `npm audit` reports 6 high and 6 moderate issues in packages used by Prisma's tooling and the Excel export. The fixes are major version changes. I did not find a path by which the application reaches them.
- Inline styles are still allowed by the browser policy, because the charts need them.
- Without Redis, rate limits are counted per server process.
- The database password was pasted into a chat. Reset it in Neon and update `.env`.

## 4. Performance
- Added nine indexes for student, fee, report card, seating, admission and salary lookups (migration `00000000000011_indexes`, applied to Neon). Their effect has not been measured.
- The web app is now sent compressed, and files with hashed names are cached for a year. API replies are unchanged.
- Removed one unused import. An attempt to run a downloaded linter was blocked by the permission mode, so unused imports were checked with a small local script instead.
- Not changed: React rendering (not profiled), pagination and query structure. The two largest script files are about 465 KB (dashboard, loaded when opened) and 445 KB (main) before compression.

## 5. Testing

| Check | Result |
|---|---|
| Server tests | 165 passed (154 before, 11 new) |
| Browser journeys | 9 passed |
| Web build | Succeeded |
| Demo school sign in on the running app | Admin sees 102 students; class teacher sees 6 and is refused users and dashboard |

The browser tests for the gallery and communication screens now check that the links are gone; their APIs are still covered by server tests. Tests run on a throwaway local database.

Not tested: real email, SMS, WhatsApp or Razorpay accounts (including whether the tighter style rule affects the Razorpay window), load testing, backup restore (see `BACKUP_RECOVERY.md`), and a penetration test by a third party.

## 6. Files changed
- Web: `navigation.js`, `AppRoutes.jsx`, `Academics.jsx`, `Overview.jsx`, `Timetables.jsx`
- Server: `app.js`, `config/logger.js`, `auth.routes.js`, `classEnrolment.routes.js`, `schema.prisma`, migration 11, `package.json` (adds `compression`)
- New: `server/scripts/demo-data.js`, `server/tests/hardening.test.js`
- Browser tests: `phase5`, `phase6`, `phase7`
- Documents: `DEPLOYMENT.md`, `SECURITY.md`, regenerated references
