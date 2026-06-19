# AI-Powered Media Processing Microservice

Users upload images; an async pipeline runs Google Cloud Vision (SafeSearch + label detection)
and a Hugging Face BLIP model (captioning) over each one, then surfaces the enriched results
back to the user in near-real-time via SSE.

## Architecture

```
                    ┌────────────┐        ┌─────────────┐
   Browser  ───────▶│  Frontend   │        │  Postgres   │
  (React SPA)        │ (nginx/Cloud Run)   │             │
                    └─────┬──────┘        └─────▲───────┘
                          │ REST + SSE           │
                          ▼                      │
                    ┌────────────┐   reads/writes │
                    │    API     │────────────────┘
                    │ (Express)  │
                    └─────┬──────┘
                          │ publish job            ▲ publish job-event (fanout)
                          ▼                          │
                    ┌────────────┐   jobs.queue   ┌──┴────────┐
                    │  RabbitMQ  │◀───────────────│  Worker   │
                    │            │  retry/DLQ      │ (pipeline)│
                    └─────┬──────┘                └─────┬─────┘
                          │ scale signal (queue depth)    │ calls
                          ▼                                ▼
                    ┌────────────┐                 ┌───────────────┐
                    │ Autoscaler │                 │ Vision API /   │
                    │  (docker   │                 │ HF Inference / │
                    │   compose) │                 │ GCS            │
                    └────────────┘                 └───────────────┘
```

- **API** (Express/TS) — auth, upload validation, enqueue, job CRUD, SSE stream. Stateless,
  horizontally scalable.
- **Worker** (Node/TS) — consumes `jobs.queue`, runs the 3-stage pipeline, writes results to
  Postgres, and publishes a status event to a fanout exchange so any API replica can push it to
  the right user's SSE connection.
- **Autoscaler** — polls RabbitMQ queue depth and runs `docker compose --scale worker=N` locally
  as a stand-in for what Cloud Run's concurrency-based autoscaling does per-service in production.
- **RabbitMQ** — work queue + retry/DLQ topology + a lightweight event fanout for SSE.
- **Postgres** — durable job/user/result state.
- **Redis** — backs the per-user upload rate limiter.
- **GCS** — durable image storage; the API issues short-lived signed URLs to the browser, nothing
  is proxied through the API.

## Pipeline order (cost optimization)

SafeSearch runs **first**. If an image is flagged (`LIKELY`/`VERY_LIKELY` on any SafeSearch
category), the job stops immediately — label detection and captioning are skipped entirely, since
there's no value in describing content that's about to be flagged. `flagged: true` jobs therefore
have `caption: null` and `labels: null`.

## Retry behavior

- Worker failures are split into `RetryableError` (network blips, 5xx/429 from external APIs,
  HF model cold-start) and `NonRetryableError` (malformed image, permanent 4xx).
- Retryable failures: up to 3 attempts total, with exponential backoff + jitter (`packages/worker/src/retry/backoff.ts`).
  Retries are implemented with a **single RabbitMQ retry-staging queue** that dead-letters back
  to the main exchange — each retried message carries its own per-message `expiration` (computed
  with jitter at publish time), so the delay actually varies per retry instead of being fixed at
  queue-creation time.
- After exhausting retries, the message goes to `jobs.dlq` and the job is marked `failed`.
- The UI's manual **Retry** button is only enabled on `failed` jobs; it resets `attempt_count` to
  0 and re-publishes as a fresh job.

## Realtime updates (SSE)

`GET /api/jobs/stream?token=<accessToken>` — `EventSource` can't send custom headers, so the
short-lived access token is passed as a query param (validated identically to the header path).
On connect/reconnect, the frontend also does one REST fetch to reconcile any updates it missed
while disconnected; SSE drives the live toast + tab updates, REST is the source of truth on load.

## Flagged content UX

Flagged jobs still completed the pipeline successfully, so they remain in the **Success** tab with
a red "Flagged: `<category>`" badge, plus a dedicated **Flagged** tab/filter for quick access. An
SSE-driven toast fires the moment a result comes back flagged.

## Auth

JWT access token (15 min) + refresh token (7 day, httpOnly cookie, rotated on use). Chosen over
sessions because it's stateless — any number of API replicas can validate a token without a shared
session store, which matters once you're running this on Cloud Run with multiple instances.

## Job list at scale ("thousands of images")

- Keyset/cursor pagination (`created_at`, `id`) — no `OFFSET`, so query cost doesn't grow with how
  deep a user has paged.
- The frontend renders the list with `react-window` (`FixedSizeList`), so DOM node count stays
  constant regardless of total job count; "load more" fires from the list's `onItemsRendered`
  callback near the end of the loaded window.

## Worker autoscaling without Kubernetes

`packages/autoscaler` polls `jobs.queue` depth via `amqplib`'s `channel.checkQueue` every 10s and
runs `docker compose up -d --scale worker=N` against the host's Docker socket — scaling out when
depth crosses `messagesPerWorker` (20) per worker (capped at 5 workers), and back down once the
queue drains, with a 30s cooldown to prevent flapping. The scaling decision is a pure function
(`scalingPolicy.ts`, unit tested) so the policy is easy to verify and tune independently of the
Docker/RabbitMQ plumbing. In the deployed (Cloud Run) environment, this local mechanism isn't
used — Cloud Run's own concurrency/CPU-based autoscaling handles it natively per service.

## Running locally

```bash
cp .env.example .env   # fill in GCS_BUCKET, GCP_KEY_FILE, HUGGINGFACE_API_TOKEN, JWT_SECRET
docker compose up --build
```

- Frontend: http://localhost:5173
- API: http://localhost:3000
- RabbitMQ management UI: http://localhost:15673 (guest/guest; host port shifted from the
  default 15672/5672 to avoid colliding with any other RabbitMQ container you may have running
  locally — see `docker-compose.yml`)

The `migrate` service runs once on startup (`prisma db push`) to create the schema before `api`
and `worker` start.

## Environment variables

| Variable | Used by | How to obtain |
|---|---|---|
| `GCS_BUCKET` | api, worker | Create a private bucket in your GCP project (Cloud Storage console). |
| `GCP_KEY_FILE` | api, worker (mounted as `GOOGLE_APPLICATION_CREDENTIALS`) | IAM & Admin → Service Accounts → create one with `Storage Object Admin` + `Cloud Vision API User` roles → Keys → Add Key → JSON. |
| `HUGGINGFACE_API_TOKEN` | worker | huggingface.co → Settings → Access Tokens (free tier is sufficient). |
| `JWT_SECRET` | api | Any long random string (`openssl rand -hex 32`). |
| `CORS_ORIGIN` | api | The frontend's origin (`http://localhost:5173` locally). |
| `VITE_API_URL` | frontend (build-time) | The API's base URL. |

Vision and Cloud Storage also need the `Cloud Vision API` and `Cloud Storage API` enabled on the
GCP project (APIs & Services → Enable APIs).

## Testing

- `packages/worker` — TDD'd: backoff/jitter bounds, pipeline stage logic (mocked Vision/HF
  clients, asserts label/caption calls are skipped on flagged content), consumer retry/DLQ state
  transitions. `npm test --workspace=@media-pipeline/worker`.
- `packages/api` — integration tests via supertest against the real Express app, with the
  Postgres/GCS/RabbitMQ dependencies injected as in-memory fakes (see `createApp(deps)` in
  `src/app.ts`). Covers auth (signup/login/duplicate-email/bad-password), upload validation
  (rejects wrong mimetype, rejects >5MB), per-user job isolation, and retry-state validation.
  `npm test --workspace=@media-pipeline/api`.
- `packages/autoscaler` — unit tests on the pure scaling-decision function.
- Run everything: `npm test` from the repo root.

## Assumptions & decisions

- **DI over Testcontainers**: API integration tests inject fake DB/storage/queue implementations
  rather than spinning up a real Postgres via Testcontainers, to keep the suite fast and
  dependency-free in CI. The real `Db`/`ObjectStorage`/`JobPublisher` implementations are thin
  enough (Prisma queries, GCS SDK calls, amqplib calls) that the risk of divergence is low; a
  follow-up would add a small number of true end-to-end tests against a docker-compose Postgres.
- **SSE over WebSockets**: status updates are one-directional (server → client), so SSE's
  simplicity (plain HTTP, auto-reconnect built into `EventSource`) won out over WebSockets.
- **In-app toast notifications, not email**: simplest to demo end-to-end within the time box;
  documented as the chosen notification channel per the spec's "your choice".
- **Bucket layout**: objects are stored at `<userId>/<uuid>-<originalFilename>` — no separate
  "thumbnail" generation; the same signed URL is used for both list and detail views for
  simplicity (a real product would generate a resized thumbnail in the pipeline).

## Known limitations / what I'd do differently with more time

- **No Testcontainers-based DB integration tests** — see above; would add a small e2e suite that
  runs against the actual docker-compose stack in CI.
- **Single retry-staging queue** means all in-flight retries (across all jobs/attempts) share one
  queue; at very high retry volume this is still fine (RabbitMQ queues handle this throughput
  easily) but a per-attempt-number queue would give cleaner observability in the management UI.
- **Autoscaler is a docker-compose-local demonstration**, not a production autoscaling mechanism —
  it shells out to the Docker CLI against the host socket, which only makes sense for the local
  `docker-compose up` deployment described in this README. In the deployed environment, Cloud
  Run's native autoscaling replaces it entirely (the autoscaler service simply isn't deployed
  there).
- **No image thumbnailing** — full-size signed URLs are used everywhere; large originals make the
  list view's images slower to load than necessary. Worth doing in the pipeline.
- **No password reset / email verification** — out of scope for the time box; signup/login only.
- **Scale-under-10x-load**: the API and worker are both stateless and horizontally scalable
  (Cloud Run already does this automatically); the likely bottleneck at 10x is the **external AI
  APIs themselves** (Vision and HF free tiers both rate-limit), not this system's own
  infrastructure — at that point you'd want a per-provider token-bucket limiter in the worker
  and/or a paid HF Inference Endpoint instead of the shared free-tier model. Postgres is the
  other long-term bottleneck under very high job volume; the `jobs`/`job_results` split already
  keeps the hot list-query table narrow, and read replicas would be the next lever.
