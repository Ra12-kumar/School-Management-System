# Security

## Controls in place
| Area | Control | Tested |
|---|---|---|
| Passwords | Argon2id (19 MiB, 2 iterations), 12 to 128 characters | Yes |
| Sessions | 10 minute access token, rotating refresh token, reuse detection, revocation | Yes |
| Lockout | 5 failures lock the account for 15 minutes | Yes |
| Rate limits | Per IP and per account on sign in, per IP on registration and recovery, per user on sensitive actions | Sign in per IP only |
| MFA | TOTP with replay protection, single use recovery codes, secret encrypted with AES-256-GCM | API yes, screen not browser tested |
| Cookies and CSRF | HttpOnly, SameSite=Strict, Secure in production, origin check and custom header | Yes (Secure flag not tested) |
| Headers | Helmet with content security policy, strict CORS, `no-store` on API responses | Yes |
| Input | Zod on every body, query and id. 100 KB limit. Parameterised queries | Yes |
| SQL injection | Prisma and tagged queries. The one unsafe call, in `db-setup.js`, runs SQL quoted by PostgreSQL `format()` | |
| XSS | React escaping, no raw HTML | No dedicated test |
| Tenancy | Server derived school id, row level security, composite keys | Yes |
| Files | Private storage, content checked type, 5 MB limit, download only through an authorised request | Yes |
| Record access | Teachers see assigned sections, students themselves, parents linked children | Yes |
| Payments | Request keys, row locks, immutable records enforced by grants and triggers | Yes |
| Webhooks | HMAC over raw bytes, constant time comparison, replay safe | Yes, with test secrets |
| Payroll | Admin only; employees read own approved slips | Yes |
| Exports | Spreadsheet formula injection neutralised | Yes |
| Audit | Insert only for the API role | Yes |
| Messaging consent | Outside channels only when the parent switched them on; changes audited | Yes |
| Message history | Status log is insert only; messages cannot be deleted by the API role | Grants applied, not separately tested |
| Provider callbacks | WhatsApp signature over raw bytes, verify token, statuses never move backwards | Yes, with test secrets |
| Attendance and marks | Teachers limited to assigned sections and subjects; corrections kept; results hidden until published | Yes |
| Logs | No bodies, passwords or tokens. Authorization and cookie headers redacted | |
| Sign in limit per account | Spaces and letter case cannot start a fresh allowance | Yes |
| Database errors in logs | Query arguments removed; only type, code and location kept | Yes |
| Browser policy | Fonts and styles from this server only; camera, microphone and location switched off | Yes |
| Role reach | Teacher, student, parent and staff refused on administrator lists | Yes |
| Links | One time tokens stored hashed, placed in the URL fragment | Yes |
| Class teacher enrolment | Needs the Class Teacher role; own class only, checked on the server against the assignment; duplicates refused under a lock | Yes |
| Aadhaar | Optional, no format check, consent recorded only if ticked, AES-256-GCM at rest, keyed digest for duplicates, kept in a separate table, only the last 4 digits ever returned | Yes |
| Gallery | Type decided by file content, 25 MB limit, hidden items only for publishers | Yes |
| Live updates | Token required, rooms chosen by the server, signals carry no records, closed when the token ends | Yes |
| Dashboard | Separate permission; money figures also need the fee report permission | Yes |
| Cache | Keys always include the school | Yes, in memory only |
| Scheduled jobs | Once per school and period, manual runs restricted, rate limited and audited | Yes, without Redis |
| Route sweep | Every protected route rejects a request without a session | Yes |
| Policy sweep | Every table with a school id has row level security | Yes |
| Headers and CORS | Checked by test | Yes |
| Guessable passwords | New passwords made of very few characters or a common word and digits are refused | Yes |
| Malformed requests | Refused with a 4xx status and no internal detail | Yes |
| Production secrets | Start is refused if the token secret or encryption key is obviously weak | Yes |
| Public website | Own strict content security policy, no scripts unless analytics is configured, no private data | Yes |
| Cleanup | Expired sessions and one time links are removed daily | Job runs tested |

## Aadhaar
Collect it only where the school is legally permitted to and needs it; it must not be a condition of admission. Confirm with counsel how UIDAI rules apply to storing the full number (they may require an Aadhaar data vault, or storing only the last 4 digits). A retention and erasure procedure is still to be decided.

## Known limitations
- **School registration is open and unverified.** Anyone who reaches the server can register a school or take a school code. Set `ALLOW_SCHOOL_REGISTRATION=false` after onboarding, until email verification or approval exists.
- **Account existence timing.** Sign in messages are identical, but a wrong password for a real account does more database work than an unknown email, which a patient attacker could measure. Rate limits slow this.
- **Deliberate lockout.** Someone who knows a school code and email can keep that account locked. An Admin password link clears the lock.
- **Rate limits are per process** unless `REDIS_URL` is set.
- MFA is optional, including for Admins.
- Message bodies contain student names, marks and remarks and are stored as sent. A retention period has not been decided.
- Uploaded files are not scanned for malware.
- No error tracking or security alerting.
- The Redis backed paths (shared rate limits, cache, job queue, socket adapter) have never run against a Redis server.
- `npm audit --omit=dev` reports 6 high and 6 moderate findings, none fixable without a major version change. Prisma 6 configuration loading (`deepmerge-ts`, `effect`) is not on the request path; fixing it needs Prisma 7. The rest come through `exceljs` 4.4.0 (`unzipper`, `glob`, `uuid`, `archiver`). This system only writes spreadsheets and never opens an uploaded one. Review again before launch.
- No penetration test or external review has been done.

## Secrets
Kept in `.env`, which git ignores. Production uses the host's secret settings. If a connection string has been shared in chat, email or a ticket, reset that database password and update `DIRECT_URL`. Changing `ENCRYPTION_KEY` breaks existing MFA enrolments.

## Data retention and deletion
Accounts are disabled, not deleted, so records stay attributable. Retention periods and an erasure procedure are still to be decided with counsel.

## Backup and recovery
A restore has been rehearsed on a local database only. Neon recovery and file backup are not set up or tested. See [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md).
