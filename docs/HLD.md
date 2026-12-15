# High level design

```mermaid
flowchart TD
  B[React web app] -->|HTTPS, one origin| A[Node and Express API]
  A --> S1[Security headers, rate limit, origin check]
  S1 --> AU[Authentication]
  AU --> TN[Tenant context from the session]
  TN --> RB[Permission check]
  RB --> SV[Business services]
  SV --> DB[(Neon PostgreSQL with row level security)]
  SV --> Q[(Redis, BullMQ, optional)]
  Q --> W[Worker and scheduler]
  W --> DB
  W --> P[WhatsApp, SMS, email]
  SV --> O[(S3 compatible storage)]
  SV --> RT[Socket.IO change signals]
  RT --> B
```
Redis, the S3 driver and the message providers are built but have not run against real services.

## Tenant isolation
Three independent layers:
1. **Application.** The school id comes only from the signed access token and is checked against the session row. No route accepts it from the client. Repository queries filter by it.
2. **Row level security.** Every tenant table has a policy bound to a transaction local setting. The API connects as a role that does not own the tables and cannot bypass policies, and refuses to start otherwise.
3. **Composite foreign keys.** Child rows reference `(school_id, id)`, so a link across schools cannot be stored, even by the owner role.

## Scaling
API instances hold no session state. With `REDIS_URL`, rate limits, the cache, the job queue and live update signals are shared between instances; without it, run one instance. Jobs run in a separate worker, or inside a single API instance when `RUN_SCHEDULER=true`. The `job_runs` table lets each job happen once per school and period however many processes try.

One gap: the worker does not raise live update signals, so changes made by a scheduled job appear on open screens at their next read.

## Latency
Each authenticated request currently makes two short transactions, about eight database round trips. This is cheap when the API and database share a region and slow when they do not. From the development machine to `us-east-2`, ordinary requests took 1.5 to 3.5 seconds. Put the API and database in the same region, near the users, before launch. See [PERFORMANCE.md](PERFORMANCE.md) for load results, which were measured on one machine.

## Failure behaviour
`/health` reports the process. `/health/ready` reports the database (and Redis if configured). Shutdown stops accepting connections and drains for up to 10 seconds.
