# Low level design

## Server layout
```
server/src/
  config/      environment validation, logger
  db/          Prisma client, withTenant(), role check
  middleware/  authenticate, authorize, validate, rate limit, origin check, errors
  modules/     one folder per area (auth, admissions, students, ...)
  storage/     private file storage, local disk or S3
  cache/       per school cache, cleared on writes
  jobs/        job definitions, once only runner, scheduler
  realtime/    Socket.IO change signals
  routes/      router assembly
  utils/       errors, crypto, password, shared schemas
```
Modules have `routes` and `service` files, and `controller`, `repository` and `validation` files where they carry enough code to earn them. Services own transactions and rules. Permissions are defined in one catalogue, `modules/roles/permissions.catalog.js`.

Simple reference data (academic years, classes, sections, subjects, campuses, rooms, assignments) uses one shared router, `modules/common/crud.js`, instead of a controller and repository each. Modules with workflow rules keep separate files.

## Rules for new tenant data
1. Add `school_id`, `@@unique([schoolId, id])` and composite relations.
2. In a migration, enable row level security and add the `tenant_isolation` policy.
3. In `scripts/db-setup.js`, grant the application role what it needs and no more.
4. Access it only inside `withTenant(auth.schoolId, ...)`.
5. Write the audit record in the same transaction as the change.
6. Add cross school tests.

## Request pipeline
helmet, CORS, `no-store`, general rate limit, origin check, body limit of 100 KB, cookies, router, `authenticate`, `requirePermission`, `validate`, controller, service, error handler. Errors are `{ error: { code, message, details, requestId } }`.

## Sessions
- Access token: JWT (HS256), 10 minutes, held in browser memory. Claims: user, session, school.
- Every request reloads the session, user status, roles and permissions, so revocation and role changes apply at once.
- Refresh token: random, stored as SHA-256, in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/v1/auth`. One row per issued token. Reusing a spent token revokes the session.
- The browser allows one refresh at a time across tabs (Web Locks), so tabs do not trigger reuse detection.
- Sessions last at most 14 days from sign in.

## Authorization
Admin holds every permission implicitly. Other roles hold rows in `role_permissions`. Admin only permissions are blocked by the service and by a database trigger. A non Admin can only assign, or act on accounts holding, roles whose permissions are a subset of their own. A row lock on the Admin role serialises changes so a school cannot lose its last active Admin.

## Jobs
`runJob(school, job, runKey)` claims a row in `job_runs` (unique per school, job and period), then does the work and marks success in one transaction. A failed or stale run is retried up to three attempts. The scheduler also catches up missed runs every 15 minutes.

## Web app layout
```
client/src/
  components/ context/ layouts/ routes/ services/ utils/
  pages/auth  pages/admin  pages/shared  pages/legal
```
Pages are lazy loaded. Server data is held by TanStack Query. Forms use React Hook Form and Zod. Screens shared by several roles live in `pages/shared` and show only what the signed in user may do.
