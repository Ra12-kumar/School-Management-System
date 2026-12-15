# School Management CRM

Multi tenant school management system. Built so far: school registration, sign in, roles and permissions, audit log, campuses and rooms, academic setup, admissions, students, teachers, staff and parent accounts, fees with receipts, payroll with salary slips, attendance, timetables, examinations with report cards, exam seating, homework, messaging, events, gallery, dashboard, live updates and scheduled jobs, isolated per school. It is not yet production ready: see [docs/PHASE_REPORTS.md](docs/PHASE_REPORTS.md).

## Requirements
Node.js 22 or later. A PostgreSQL database (Neon, or the bundled local one). Redis is optional for a single server.

## First run
```
npm install
npm run setup:env      # writes .env with random secrets (see below for Neon)
npm run db:setup       # migrations, restricted app role, permission catalogue
npm run dev:server     # API on http://localhost:4000
npm run dev:client     # web app on http://localhost:5173  (second terminal)
npm run worker         # scheduled jobs and message retries (or set RUN_SCHEDULER=true)
```

**Neon:** run `setup:env` with the owner connection string in the `NEON_OWNER_URL` environment variable. It derives the direct URL for migrations and a pooled URL for a new restricted role. Never point `DATABASE_URL` at the owner role: the server refuses to start.

**Local database:** run `setup:env` without that variable, then keep `npm run db:local` running in its own terminal. No Docker or existing PostgreSQL is needed.

## Tests
```
npm test                 # API and database tests on a throwaway local PostgreSQL
npm run build
npm run test:e2e         # browser tests in Microsoft Edge (set E2E_CHANNEL to change)
npm run docs             # regenerate API, schema and permission references
```
Tests never read database addresses from `.env`.

## Production
`npm run build`, then `npm run db:setup`, then `npm start` with `NODE_ENV=production`. The API serves the built web app, so set `APP_ORIGIN` to that one public address and `TRUST_PROXY=1` behind Render. Deployment has not been performed or verified yet. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documents
See [docs/](docs/). Start with [PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md) and [IMPLEMENTATION_TRACKER.md](docs/IMPLEMENTATION_TRACKER.md).
