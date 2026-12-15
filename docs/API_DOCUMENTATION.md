# API

Base path `/api/v1`. JSON only. Send `Authorization: Bearer <accessToken>` unless marked public. Errors are `{ "error": { "code", "message", "details?", "requestId" } }`. No endpoint accepts a school id.

Every endpoint with its permission and fields is listed in [API_REFERENCE.md](API_REFERENCE.md), which is generated from the code. This file records behaviour that a field list does not show.

## Academics, staff and students
- List endpoints take `page`, `pageSize` and, where useful, `search` and filters. They answer `{ items, total, page, pageSize }`.
- Admission states move INQUIRY, APPLICATION, VERIFICATION, APPROVED, ENROLLED, with REJECTED from any open state. Only an Admin approves, and only after every document is verified.
- Enrolment creates the student, numbers, placement and accounts in one transaction and returns one time `activations` links.
- Uploads send the file as the raw body with an `X-File-Name` header. PDF, JPEG, PNG or WebP up to 5 MB, checked by content. Downloads need the same authorisation as the record.
- A student outside the caller's scope answers 404.

## Fees and payroll
- Amounts are decimal strings with up to two places.
- Payments and refunds require an `Idempotency-Key` header (8 to 100 characters). Repeating a key with the same request returns 200 and changes nothing; with a different amount it returns 409.
- A payment may not exceed the outstanding balance. Without `allocations` it settles the oldest due charges first.
- `POST /fees/students/:studentId/orders` starts an online payment and answers 409 `NOT_CONFIGURED` without gateway keys.
- `POST /api/v1/webhooks/razorpay` takes no sign in. It requires a valid `x-razorpay-signature` over the raw body and records each provider event and payment once.
- Students and parents can read only their own ledger and receipts. Employees see their own salary slips once approved.

## Attendance, timetable, examinations and seating
- A register holds one status per student per day. Changing a submitted value needs a `reason` and is kept as a correction. Teachers can reach back 7 days; older days need `attendance.manage`.
- Percentage is present plus late divided by the days on which the student's register was taken.
- A section has at most one draft and one published timetable. Publishing archives the earlier one and re-checks teacher and room clashes.
- Marks are saved per paper and section, then submitted. Publication needs every sheet submitted and creates report cards. Withdrawing removes them until republished.
- Seating plans are one per examination and date. Moving a student onto an occupied seat swaps the two.
- Students and parents see only published results and seats.

## Messages and notifications
- Every event writes its messages in the same database transaction, then they are sent. Statuses: `SENT` means the provider accepted it; `DELIVERED` and `READ` come only from the reader or a provider report; `NOT_CONFIGURED` means no credentials, and nothing was sent.
- In app notifications always go to the student and linked parents. Email, SMS and WhatsApp go to a parent only for the channels they switched on.
- Failed sends retry after 1, 5, 30 and 120 minutes, five attempts in all. A send interrupted by a crash is marked failed rather than repeated.
- A school can reword, switch off or require approval for each message on each channel. Absence notices are switched off the same way.
- WhatsApp sends only approved templates through the official Cloud API. Register the callback `/api/v1/webhooks/whatsapp` with Meta; reports are verified with `WHATSAPP_APP_SECRET`.
- SMS uses Twilio. Sending to Indian numbers also needs DLT registration of the sender and templates.
- Password reset links are emailed directly when email is configured and are never stored in message history.

## Events, gallery, dashboard and live updates
- The calendar combines events with examination papers and fee due dates, read from their own records. Holidays and deadlines are events of that type; there is no separate academic calendar table.
- Unpublished events and hidden gallery items are visible only with `events.manage`.
- Gallery uploads send the file as the body; type is decided by its first bytes. JPEG, PNG, WebP or MP4, up to 25 MB.
- Dashboard figures need `analytics.read`; money figures also need `fees.reports`. Monthly and yearly revenue are receipts less refunds, in the month of the chosen date and the chosen academic year.
- Live updates: connect Socket.IO at `/socket.io` with `auth: { token }`. The only message is `changed { area }`; read the data again through the API. The connection closes when the token expires.

## Class teacher enrolment (`/class-enrolment`)
A class teacher holds both the Teacher and Class Teacher roles and has a "class teacher" assignment in the current academic year.
- `GET /classes`: the signed in teacher's own classes.
- `POST /students`: admits a student into one of those classes without an Admin approval step. 403 for any other class, 409 for a duplicate or a full section.
- `GET /students/:id/details`: mobile, email, masked Aadhaar and class teacher, for record managers, the family and the class teacher.
- `GET` and `PUT /students/:id/photo`: photograph. Adding needs the class teacher or `students.manage`.

## Scheduled jobs
- `GET /jobs` (`audit.read`): job list and the school's run history.
- `POST /jobs/:name/run` (`school.update`): runs one job now for your school. Rate limited and audited. Returns `result`, `skipped` or `failed`.
- Schedules are in Asia/Kolkata time.

## Auth
| Method and path | Access | Body | Result |
|---|---|---|---|
| POST /auth/register-school | public | `school{name,code}`, `admin{fullName,email,password}`, `acceptTerms:true` | 201 `accessToken` and cookie |
| POST /auth/login | public | `schoolCode,email,password,code?` | 200 token. 401 `INVALID_CREDENTIALS`, `MFA_REQUIRED`, `MFA_INVALID` |
| POST /auth/refresh | cookie | header `X-Requested-With: school-crm` | 200 token, rotated cookie |
| POST /auth/logout | cookie | same header | 204 |
| POST /auth/forgot-password | public | `schoolCode,email` | 202 `emailDeliveryConfigured:false` |
| POST /auth/set-password | public | `token,password` | 204. 410 `LINK_INVALID` |
| GET /auth/me | signed in | | user, roles, permissions, school |
| GET /auth/sessions | signed in | | `items` |
| DELETE /auth/sessions/:id | signed in | | 204 |
| POST /auth/logout-all | signed in | | 204 |
| POST /auth/change-password | signed in | `currentPassword,newPassword` | 204, other sessions end |
| POST /auth/mfa/setup | signed in | `password` | `secret,otpauthUrl` |
| POST /auth/mfa/enable | signed in | `code` | `recoveryCodes` |
| POST /auth/mfa/disable | signed in | `password` | 204 |

## School
| Method and path | Permission | Notes |
|---|---|---|
| GET /school | school.read | own school |
| PATCH /school | school.update | name, contactEmail, contactPhone, address, city, state, postalCode |
| GET /school/overview | users.read | `usersByRole` |

## Users
| Method and path | Permission | Notes |
|---|---|---|
| GET /users | users.read | `page,pageSize(max 100),search,status,roleId,sort,order` |
| GET /users/:id | users.read | 404 if not in your school |
| POST /users | users.manage | `fullName,email,phone?,roleIds`. Returns `activation{url,expiresAt}`, 72 hours |
| PATCH /users/:id | users.manage | `fullName,phone,status(ACTIVE or DISABLED),roleIds` |
| POST /users/:id/password-link | users.manage | new one time link |

## Roles
| Method and path | Permission | Notes |
|---|---|---|
| GET /roles | roles.read or users.manage | |
| GET /roles/permissions | roles.read | catalogue with `adminOnly`, `available` |
| POST /roles | roles.manage | `name,description?,permissionKeys` |
| PATCH /roles/:id | roles.manage | Admin role cannot change, built in roles cannot be renamed |
| DELETE /roles/:id | roles.manage | custom and unassigned only |

## Audit
GET /audit-logs (audit.read): `page,pageSize,action(prefix),actorId,from,to`.

## Health (outside the base path, public)
GET /health and GET /health/ready.
