# Backup and recovery

## State
| Item | State |
|---|---|
| Restore rehearsal on a local database | Passed, 13 December 2026 |
| Neon point in time restore | **Not rehearsed** |
| Off site database export | **Not set up** |
| Uploaded file backup | **Not set up** |
| Recovery targets (how much data may be lost, how long recovery may take) | **Not agreed** |

## What the local rehearsal showed
`node server/scripts/restore-rehearsal.js` fills a throwaway database, copies it, destroys the original, restores the copy, compares every table row for row (70 tables, 140 rows, identical), signs in, and starts the worker, which catches up on its jobs. It shows the application works on restored data. It copies database files and says nothing about Neon.

## Database
**Neon restore (primary).** Neon keeps history for a window that depends on the plan. Check the window in the console and make sure it is long enough to notice a mistake.

Rehearse this before storing real school data, and then every quarter:
1. Note the time, then change a test record.
2. In the Neon console create a branch from the time noted.
3. Point a local copy of the app at the branch: same roles and passwords, different host, in a separate `.env`.
4. Confirm the change is absent, sign in works and row counts look right.
5. Delete the branch. Record the date and how long it took.

**Off site export (second copy).** Protects against losing the Neon account or project. Run daily from a machine or scheduled task you control:

```
pg_dump --format=custom --no-owner --file=school-crm-YYYY-MM-DD.dump "$DIRECT_URL"
```

`pg_dump` must be the same major version as the server or newer. Use the owner role. If it reports a row level security error, use a role that bypasses it; never add `--enable-row-security`, which silently exports only some rows. Encrypt the file, keep it in a different provider, and restore one into an empty database regularly. A restore also needs the application role, which `npm run db:setup` creates.

## Uploaded files
The database holds only file keys, so a database restore does not bring files back.
- Turn on object versioning in the bucket.
- Replicate or copy the bucket to a second location.
- Keys begin with the school id, so one school's files can be restored alone.
- After a database restore, files uploaded after the restore point remain in the bucket without a record. Deleted files return only if versioning was on.

## Secrets
Keep `ENCRYPTION_KEY` and provider keys in a password manager, separate from backups. Without `ENCRYPTION_KEY`, restored two step verification enrolments cannot be used.

## Migration rollback
Migrations only move forward.
1. Before a release with a migration, create a Neon branch as a restore point.
2. Prefer changes the previous release can live with: add columns and tables first, remove them in a later release.
3. If the code is faulty and the migration only added things, roll back to the previous deploy in Render and leave the database.
4. If data is damaged, stop the web and worker services, restore to the time before the release, redeploy the previous release. Everything entered since then is lost, so export it first if possible.
5. Fix a faulty migration with a new migration. Do not edit an applied one.

## Incident order
1. Stop writes (suspend web and worker).
2. Keep the damaged database; do not overwrite it.
3. Restore to a branch and check it.
4. Switch `DATABASE_URL` and `DIRECT_URL`, start the services, run the deployment checks.
5. Tell affected schools what was lost.
