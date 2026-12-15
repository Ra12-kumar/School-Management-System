# Database schema

Source of truth: `server/prisma/schema.prisma` and `server/prisma/migrations/`. Change the database only through migrations.

Every table, column, relationship and unique key is in [SCHEMA_REFERENCE.md](SCHEMA_REFERENCE.md), which is generated from the Prisma schema. This file records the rules behind them.

## Phase 1 tables
| Table | Tenant | Purpose and main constraints |
|---|---|---|
| schools | itself | Unique `code` with format check, status, profile, terms acceptance |
| permissions | global | Catalogue copied from code. Unique `key`. Read only to the API |
| roles | yes | Unique `(school_id, key)` and `(school_id, name)` |
| role_permissions | yes | PK `(role_id, permission_id)`. Trigger rejects admin only permissions |
| users | yes | Unique `(school_id, email)`, lower case check, active requires a password hash |
| user_roles | yes | Composite FKs to users and roles of the same school |
| sessions | yes | Expiry and revocation |
| refresh_tokens | yes | Unique token hash, `used_at` for reuse detection |
| password_tokens | yes | Unique token hash, expiry, single use |
| audit_logs | yes | Insert and select only for the API role. `actor_id` is deliberately not a foreign key so history never blocks or changes |

All keys are UUIDs. Timestamps are `TIMESTAMPTZ`. `audit_logs` and the link tables are never updated, so they have only `created_at`.

## Phase 5 to 7 rules
- A message is one `notifications` row per recipient and channel, deduplicated by key. `communication_logs` is insert only for the API role.
- Events cover the academic calendar: holidays and deadlines are event types. Exam and fee dates are read from their own tables.
- Gallery files live in private storage; the row holds the key.
- `job_runs` is unique per school, job and period, which is what makes a job happen once.

## Phase 4 rules
- One attendance row per student per day; corrections and remarks are append only for the API role, and attendance cannot be deleted.
- One published and one draft timetable per section and year (partial unique indexes). Teacher and room clashes are checked under a per school advisory lock.
- A seat can hold one student and a student one seat in a plan (unique constraints).
- Report cards are a snapshot taken at publication.

## Phase 3 rules
- A balance is charge amount, less live discounts, less allocations of payments with status SUCCEEDED. Refunds add negative allocations. It is computed, never stored.
- Money is `NUMERIC(12,2)`; application arithmetic is in whole paise.
- Each student has one fee account row, locked before any change to their money.
- Triggers refuse changes to a payment's amount, method, date or student, to a charge's amount, and to an approved salary slip (which may only become PAID).
- The API role cannot delete accounts, charges, discounts or payments, and cannot update or delete allocations, refunds, salary payments or gateway events.
- One charge per student per fee item and period, so charging a class again adds nothing.

## Phase 2 rules
- One current academic year per school and one class teacher per section and year (partial unique indexes).
- One enrolment per student per year, and unique roll numbers per section and year. Earlier years are never rewritten.
- Section capacity is checked under a row lock.
- Gap free admission and student numbers come from `sequences`, incremented in the same transaction.
- `admission_events` and `audit_logs` can be inserted and read, not changed or deleted, by the API role.
- Uploaded files are stored outside the database. Rows hold a storage key that starts with the school id and is never returned to clients.
