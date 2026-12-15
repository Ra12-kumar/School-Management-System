# Project overview

## Goal
A software service for many independent schools. Each school manages admissions, academics, fees, payroll, attendance, examinations, timetables, communication and events, without being able to see any other school.

## Users
Admin, Teacher, Student, Working Staff and Parent. Admins can add custom roles for job duties (accountant, receptionist, librarian).

## Starting point
The project directory was empty at the start, so there was no existing code, configuration or deployment to preserve.

## Delivery phases
| Phase | Scope | State |
|---|---|---|
| 1 | Foundation: tenancy, authentication, roles, audit | Built |
| 2 | Profile, locations, academic years, classes, students, admissions, staff, parents | Built. See the tracker for what is not yet browser tested |
| 3 | Fees, payments, receipts, payroll | Built. Online payment needs a gateway account |
| 4 | Attendance, timetable, examinations, seating, results | Built. See the tracker |
| 5 | Messaging providers, notifications, parent portal | Built. No real provider account used yet |
| 6 | Events, gallery, calendar, analytics, reports | Built |
| 7 | Redis, workers, scheduled jobs, performance, backups, deployment | Jobs, cache and load test done. Redis, Neon recovery and deployment not verified |

## Key decisions
| Decision | Reason |
|---|---|
| Modular monolith | One deployable until a measured need says otherwise |
| Shared database, `school_id` on every tenant row | Required by the brief, operable for many schools |
| API serves the web app in production | One origin keeps the refresh cookie `SameSite=Strict`. Separate `onrender.com` services would be cross site |
| Prisma 6 | The project is JavaScript. Prisma 7 changes client generation and can be taken as a separate upgrade |
| Sign in needs school code, email and password | The same email may exist at two schools |
| No component library (shadcn) | A few plain components cover the screens and keep the restrained look the brief asks for |
| Redis optional | A single small server needs no extra service |
| Phosphor icons, IBM Plex Sans | The brief rules out the common defaults |
| `embedded-postgres` for tests | A real PostgreSQL with no Docker or shared database |

## Inputs still needed before production
S3 compatible storage, a payment gateway account, WhatsApp Business, SMS and email accounts, a GitHub repository, a Render account with Redis, agreed performance and recovery targets, and counsel review of the legal drafts. See [PHASE_REPORTS.md](PHASE_REPORTS.md) for acceptance status.
