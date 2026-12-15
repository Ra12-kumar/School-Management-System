# Implementation tracker

Statuses: NOT_STARTED, IN_PROGRESS, BLOCKED, IMPLEMENTED, TESTED, VERIFIED.
VERIFIED means screen, API, database, permissions and tests were all checked. TESTED means automated tests cover the server but not the whole path. "n/a" means the layer does not apply.
"Section" is the section number in the project brief.

## Phase 1
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| F-01 (3) | Project | Inspection and architecture documents | n/a | n/a | n/a | n/a | n/a | IMPLEMENTED | Keep current |
| T-01 (4) | Tenancy | School registration | VERIFIED | VERIFIED | VERIFIED | IMPLEMENTED | VERIFIED | VERIFIED | Email verification or approval |
| T-02 (4) | Tenancy | Isolation, RLS, composite keys | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Extend to every new module, file, cache, job and socket |
| R-01 (5) | RBAC | Roles, permissions, custom roles | IMPLEMENTED | VERIFIED | VERIFIED | VERIFIED | TESTED | TESTED | Browser test of role edit and delete. Record level rules with later modules |
| A-01 (23) | Auth | Sign in, refresh, sign out | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | |
| A-02 (23) | Auth | Lockout and rate limiting | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | TESTED | Redis store in production |
| A-03 (23) | Auth | Password change, activation and reset links | IN_PROGRESS | TESTED | TESTED | TESTED | TESTED | IN_PROGRESS | Email delivery (Phase 5). Change password screen not browser tested |
| A-04 (23) | Auth | Two step verification | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | TESTED | Browser test, QR code |
| A-05 (23) | Auth | Session list and revocation | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | TESTED | Browser test of revoking another session |
| U-01 (5) | Users | Create, edit, disable, roles | IMPLEMENTED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Edit and disable screens not browser tested |
| S-01 (18) | School | School profile | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Logo (needs storage) |
| L-01 (20) | Audit | Append only audit log and viewer | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | |
| UI-01 (22) | Design | Shell, design tokens, states, mobile | IMPLEMENTED | n/a | n/a | n/a | IN_PROGRESS | IMPLEMENTED | Accessibility audit, more screen sizes. Global search covers pages and users only |
| H-01 (30) | Ops | Health endpoints | n/a | TESTED | n/a | TESTED | TESTED | TESTED | |
| LG-01 (28) | Legal | Draft terms, privacy, cookies, data protection, support | IMPLEMENTED | n/a | n/a | n/a | NOT_STARTED | IMPLEMENTED | Counsel review, operator details in brackets |

## Phase 2
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| LOC-01 (11) | Locations | Campuses, rooms, benches, seats | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | TESTED | Campus photographs (Phase 6). Screen not browser tested |
| AY-01 (8) | Academics | Years, classes, sections, subjects, promotion, roll numbers, history | IMPLEMENTED | VERIFIED | VERIFIED | VERIFIED | TESTED | TESTED | Browser tests of promotion, roll numbers, subjects |
| ADM-01 (7) | Admissions | Workflow, numbers, documents, export, transfer, readmission | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Browser tests of export, transfer, readmission. S3 driver not run against a real bucket |
| STU-01 (8) | Students | Profiles, guardians, documents, enrolments | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | |
| TCH-01 (10) | Staff | Teachers, working staff, photographs, assignments, scoped visibility | IMPLEMENTED | TESTED | TESTED | TESTED | TESTED | TESTED | Browser tests of staff, photographs, assignments |
| PAR-01 (6) | Parents | Accounts, links, consent preferences, child only access | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Fees, attendance and results views arrive with those modules |

## Phase 3
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| FEE-01 (9) | Fees | Categories, class and year structures, charges, discounts, scholarships, late fees | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Browser tests of discounts, cancellation, late fees. Scheduled late fees and reminders (Phase 7) |
| PAY-01 (9) | Payments | Partial payments, receipts, refunds, reversals, reconciliation, reports, webhooks | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | IN_PROGRESS | Online payment not run against a real Razorpay account. One gateway account serves all schools. Charts (Phase 6) |
| SAL-01 (10) | Payroll | Salary structures, drafts, approval, payment records, PDF slips, own access | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Monthly draft job (Phase 7). Records payments, does not move money |

## Phase 4
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| ATT-01 (14) | Attendance | Registers, corrections, student and teacher attendance, reports, export | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Browser tests of overview, reports, teacher register. Absence notices (Phase 5) |
| TT-01 (13) | Timetable | Periods, versions, conflict checks, own and class views | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Teacher availability rules are not modelled |
| EX-01 (15) | Examinations | Papers, mark entry, submission, publication, report cards, PDF | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | One grading scale per examination |
| SEAT-01 (12) | Seating | Five arrangements, capacity checks, manual swaps, charts, PDF | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Drag and drop not browser tested (select and place is). Room photographs |
| HW-01 (5) | Homework and progress | Homework, remarks, attendance and result history | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | |

## Phase 5
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| COM-01 (16, 27) | Communication | Templates, consent, approval, outbox, retries, history, in app inbox, announcements, WhatsApp callbacks | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | No message has been sent through a real email, SMS or WhatsApp account. Event and salary slip notices have no browser test |

## Phase 6
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| EVT-01 (17) | Events and calendar | Events, holidays and deadlines, audiences, drafts, month view, reminders | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Yearly view is by paging months. Editing and reminding have no browser test |
| GAL-01 (11, 17) | Gallery | Photographs, posters, videos, campus photographs, private storage | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Video upload not exercised with a real MP4. 25 MB limit. No virus scanning |
| ANA-01 (18) | Dashboard | Figures, charts, tables, filters, academic report export | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | TESTED | Filter controls and report download have API tests only |
| RT-01 (19) | Live updates | Authenticated sockets, school and permission rooms | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | VERIFIED | Across several servers needs the Redis adapter (Phase 7) |

## Phase 7
| ID | Module | Description | Frontend | Backend | Database | Security | Testing | Completion | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| JOB-01 (26) | Jobs | Eight scheduled jobs, once per school and period, retries, history, manual run | VERIFIED | TESTED | VERIFIED | VERIFIED | TESTED | TESTED | Cron timing not observed over real days. BullMQ path never run |
| CACHE-01 (24) | Caching | Reference lists and dashboard, cleared on writes | n/a | TESTED | n/a | TESTED | TESTED | IN_PROGRESS | Redis store never run |
| SCALE-01 (25) | Scaling and monitoring | Stateless API, shared limits and sockets through Redis, health checks, logs | n/a | IMPLEMENTED | n/a | IMPLEMENTED | IN_PROGRESS | BLOCKED | Needs a Redis server and two instances. No error tracker or alerting |
| PERF-01 (29, 31) | Performance | Load test of busiest reads | n/a | TESTED | TESTED | n/a | TESTED | TESTED | Targets not agreed. One machine, reads only |
| DR-01 (30) | Recovery | Restore rehearsal, procedures, rollback plan | n/a | n/a | TESTED | n/a | TESTED | BLOCKED | Neon restore, off site export and file backup need account access and decisions |
| DEP-01 (2, 32) | Deployment | Render blueprint, GitHub Actions workflow, guide | n/a | n/a | n/a | n/a | NOT_STARTED | BLOCKED | Needs GitHub repository, Render, S3 and Redis. Neither file has ever run |
| A11Y-01 (22) | Accessibility | Automated WCAG 2 A and AA scan of sign in and 14 screens | VERIFIED | n/a | n/a | n/a | TESTED | TESTED | No keyboard or screen reader review by a person |

## Test record, 12 December 2026
| Run | Result |
|---|---|
| `npm test` (PostgreSQL 18, local) | 43 of 43 passed |
| `npm run build` | Succeeded |
| `npm run test:e2e` (Edge, built app) | 1 of 1 passed, no page errors |
| Manual smoke test on Neon (register, read, sign out everywhere, clean up) | Passed |
| Load, restore and accessibility tests | Not run |

## Test record, Phase 2, 12 December 2026
| Run | Result |
|---|---|
| `npm test` | 59 of 59 passed |
| `npm run build` | Succeeded |
| `npm run test:e2e` | 2 of 2 passed, no page errors |
| `npm run db:setup` on Neon | Phase 2 migration applied |

## Test record, Phase 3, 13 December 2026
| Run | Result |
|---|---|
| `npm test` | 77 of 77 passed |
| `npm run build` | Succeeded |
| `npm run test:e2e` | 3 of 3 passed, no page errors |
| `npm run db:setup` on Neon | Phase 3 migration applied |

An allocation order defect (two charges with one due date settled in random order) was found by an intermittent test failure and fixed.

## Test record, Phase 4, 13 December 2026
| Run | Result |
|---|---|
| `npm test` | 102 of 102 passed |
| `npm run test:e2e` | 4 of 4 passed, no page errors |

A defect found by these tests was fixed: with overlapping academic years, registers could use the wrong year.

## Test record, Phase 5, 13 December 2026
| Run | Result |
|---|---|
| `npm test` | 119 of 119 passed |
| `npm run test:e2e` | 5 of 5 passed, no page errors |
| `npm run db:setup` on Neon | Phase 5 migration applied |
| Delivery through real providers | Not run, no accounts |

A defect found by the browser journey was fixed: announcements to parents ignored the channels they had chosen.

## Test record, Phase 6, 13 December 2026
| Run | Result |
|---|---|
| `npm test` | 130 of 130 passed |
| `npm run test:e2e` | 6 of 6 passed, no page errors |
| `npm run db:setup` on Neon | Phase 6 migration applied |

A defect found by these tests was fixed: opening a gallery file failed for anyone without the publishing permission.

## Test record, Phase 7, 13 December 2026
| Run | Result |
|---|---|
| `npm test` | 139 of 139 passed |
| `npm run build` | Succeeded |
| `npm run test:e2e` | 7 of 7 passed, no page errors, includes the accessibility scan |
| `node server/scripts/load-test.js` | Within the proposed target, see PERFORMANCE.md |
| `node server/scripts/restore-rehearsal.js` | Passed on a local database |
| `npm run db:setup` on Neon | Phase 7 migration applied |
| Redis, Render, GitHub Actions, Neon restore | Not run |
