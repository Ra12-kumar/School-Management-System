# Performance

## Target
97.5 percent of common reads answered within 500 ms at 20 concurrent connections, one school of 2,000 students, with no errors. **This target is a proposal. It has not been agreed.**

## Result, 13 December 2026
`node server/scripts/load-test.js`: 2,000 students, 8,000 charges, 120,000 attendance marks, 20 connections, 10 seconds per endpoint.

| Endpoint | Requests per second | Median ms | 97.5th percentile ms | Errors |
|---|---|---|---|---|
| Signed in user | 639 | 28 | 56 | 0 |
| Class list (cached) | 707 | 26 | 44 | 0 |
| Student list page | 168 | 114 | 155 | 0 |
| Student search | 182 | 105 | 139 | 0 |
| One student's fees | 257 | 73 | 113 | 0 |
| Outstanding fees page | 74 | 264 | 346 | 0 |
| Dashboard (cached 15 s) | 650 | 28 | 46 | 0 |

The dashboard takes about 250 ms when worked out from scratch. Before caching it reached only 24 requests per second.

## What this does not show
- API, database and load tool shared one machine with a local database. Against Neon, every request adds network round trips. Put the API and database in the same region.
- Only reads of one school. No writes under load, no many schools at once, no login load (password hashing is deliberately slow), no open sockets at scale, no long run.
- Outstanding fees is the slowest read and will grow with the number of charges. It is the first thing to revisit for large schools.

Run the test again against a staging deployment before setting a real capacity figure.
