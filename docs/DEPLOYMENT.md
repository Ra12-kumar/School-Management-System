# Deployment

**State: not deployed.** `render.yaml` and the CI workflow are written but have never run on Render or GitHub. Treat the first deployment as a test.

## What runs
| Process | Command | Notes |
|---|---|---|
| Web | `npm start` | API, live updates and the built web app on one origin |
| Worker | `npm run worker` | Scheduled jobs and message retries |
| Key value store | Redis compatible, eviction off | Rate limits, cache, job queue, live updates between web instances |
| Database | Neon PostgreSQL | |
| Files | S3 compatible bucket, private | |

## Choose a layout
**Single service (tested locally, the safer first step).** One web instance, `RUN_SCHEDULER=true`, no `REDIS_URL`, no worker. In `render.yaml` set `numInstances: 1`, remove the worker, the key value store and both `REDIS_URL` entries.

**Scaled (as written in `render.yaml`).** Two web instances, one worker, one key value store. The Redis paths (BullMQ queue, shared cache, shared rate limits, Socket.IO adapter) have never run against a Redis server. Verify them on a staging copy using the checks below.

Never run more than one web instance without `REDIS_URL`: rate limits and caches would differ between instances and live updates would reach only some users.

## Before the first deployment
1. Put the code in a private GitHub repository. Check that `.env` is not in it.
2. Reset the Neon database password if it has ever been sent in a chat, email or ticket. Choose the Neon region closest to your users and create the Render services in the closest region to it.
3. Create a private S3 compatible bucket and an access key limited to that bucket.
4. Prepare the values Render will ask for:

| Variable | Value |
|---|---|
| `DIRECT_URL` | Neon owner role, direct host. Used only by `db:setup` |
| `DATABASE_URL` | A different, restricted role on the pooled host. `db:setup` creates it from this URL, so choose a long random password |
| `ENCRYPTION_KEY` | 64 hex characters. Store a copy outside Render |
| `APP_ORIGIN` | The one public `https://` address of the web service |
| `S3_*` | Endpoint, region, bucket, access key |
| Payment and messaging | Leave empty until the accounts exist. The app says "not set up" |

5. In Render, create a Blueprint from the repository.

The pre deploy command runs migrations. Render offers it on paid web services. On a plan without it, run `npm run db:setup` from a trusted machine before each release.

## After each deployment
- `GET /health` and `GET /health/ready` return 200. `ready` lists database, and Redis when configured.
- Sign in, then reload the page (refresh cookie works).
- Upload and open a document (bucket works).
- Change something in one browser and see it in another (live updates work).
- As an administrator, run a job with `POST /api/v1/jobs/cleanup/run` or wait for the worker. The Scheduled jobs screen is hidden.
- Next day: the scheduled runs appear in `GET /api/v1/jobs`.
- With Redis and two instances: repeat the live update check several times, and confirm ten wrong passwords lock out across instances.

## Provider callbacks
| Provider | Address |
|---|---|
| Razorpay | `APP_ORIGIN/api/v1/webhooks/razorpay` |
| WhatsApp | `APP_ORIGIN/api/v1/webhooks/whatsapp` |

WhatsApp messages sent outside a customer's 24 hour window need templates approved by Meta.

## Public website and search
Set the public site variables in `.env.example`, then follow the Google steps in [SEO.md](SEO.md). Keep `SITE_INDEXING=false` on test servers.

## Monitoring
- Point an external uptime monitor at `/health/ready` and have it alert a person.
- Logs are structured JSON on standard output, without bodies or credentials. Each error response carries a `requestId` that appears in the log.
- Failed jobs show in `GET /api/v1/jobs` and failed messages in `GET /api/v1/notifications/log`. Their screens are hidden, so check these or the logs.
- **There is no error tracking service and no alerting inside the application.** Add one before relying on the system.

## Releases and rollback
See [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md).
