# DevRank Architecture

DevRank is a TypeScript monorepo for developer assessment and recruitment. The root npm workspace contains four packages:

- `apps/web`: Next.js App Router UI for candidates and recruiters.
- `apps/api`: Express REST API. It owns authentication, consent enforcement, profile and recruiter workflows, and access to persistent application data.
- `apps/worker`: asynchronous collection, repository analysis, scoring, and report generation workers. Redis and BullMQ provide queueing and caching as these milestones are implemented.
- `packages/contracts`: shared TypeScript contracts, with Zod schemas added in Days 4–5.

## Data and processing

PostgreSQL 16 is the system of record, accessed through Prisma from the API and worker. Redis 7 supports background jobs and cache entries. The API accepts requests from the web app and coordinates durable workflows with the worker. External platform data is collected with provenance, deterministic role-based scoring produces all numerical results, and OpenAI is limited to evidence-grounded explanations and summaries.

```text
Browser → Next.js Web → Express API → PostgreSQL
                                  ├→ Redis / BullMQ → Worker
                                  └→ External platform APIs / OpenAI
```

The four supported role targets are SDE, Frontend, Backend, and Full Stack. Candidate data collection consent, recruiter discovery, recruiter outreach, and contact sharing remain separate permissions enforced by the API. AI output does not assign or change scores.

## Local development

Copy `.env.example` to `.env`, then run `docker compose up -d` to start PostgreSQL and Redis. Use the root npm scripts to run workspace type checks, linting, formatting checks, and builds. The API exposes `GET /health` for a basic process health check; database readiness will be added with the Prisma milestone.

## Background collection

Run `npm run dev:worker` locally or `node apps/worker/dist/index.js` after building the workspaces. The worker connects using `DATABASE_URL` and `REDIS_URL`. A trusted producer creates a pending `CollectionRun` in PostgreSQL and calls `enqueueCollectionRun(client, queue, collectionRunId)`. The producer records queue intent and the pending event before publishing a stable BullMQ job ID. The worker derives the candidate from the run. Queue messages carry only the run ID.

The pipeline advances through pending, collecting, scanning, scoring, generating feedback, and done. PostgreSQL stores progress, validated collection events, per-source checkpoints, manual fallback flags, and structured failure codes in `CollectionRun.metadata.pipeline`. Each evidence write and its checkpoint commit together. Recovery skips completed sources, resumes from the saved phase, and reuses an existing score or feedback report. Partial observations survive retries and can support an assessment. An exhausted upstream failure can produce Insufficient Data. Consent withdrawal and unrecoverable worker failures end the run as failed.

An expiring, token-owned Redis lease serializes jobs for a candidate. A PostgreSQL candidate lock also guards admission and writes. An admitted run keeps its claim while waiting on a retry, and the cooldown starts at admission. Consent is rechecked on each attempt, before outbound requests, and before committing evidence. Codeforces pacing and upstream rate-limit windows are shared by workers on the queue. Exponential retry delays stop increasing at the configured cap and are extended when an upstream Retry-After or reset requires more time. [.env.example](../.env.example) lists the worker settings.

`SIGINT` and `SIGTERM` stop intake and drain in-flight work before closing connections. BullMQ recovers a stalled job once. The worker reconciles terminal queue failures into PostgreSQL and republishes missing jobs from saved queue intent. Event and process logs use controlled codes and messages. Credentials, payloads, and submitted URLs stay out of logs. [BullMQ stalled jobs](https://docs.bullmq.io/guide/workers/stalled-jobs) · [BullMQ retries](https://docs.bullmq.io/guide/retrying-failing-jobs)

## Collection API and dead-letter recovery

`POST /api/v1/candidate/collect` reserves a run for the authenticated candidate under the PostgreSQL candidate lock. A concurrent or pending run returns 409. A cooldown returns 429 with `Retry-After`. Accepted requests return 202 once PostgreSQL stores the queue intent. The API tries to publish immediately, and the worker republishes missing jobs when Redis is available. `GET /api/v1/candidate/status` reads the candidate's latest run from PostgreSQL and returns progress, manual fallback platforms, and ordered events with controlled messages.

`GET /api/v1/admin/dlq` paginates durable failed runs in the collection queue. Its job IDs remain usable after BullMQ retention expires. `POST /api/v1/admin/dlq/:jobId/retry` rechecks role eligibility, consent, active runs, and cooldown. It creates a successor run and records the administrator and source job in the same transaction. Concurrent replays of one failed job return the same successor. The original failure history remains available.

## Collection evidence cache

The worker reuses validated GitHub, Codeforces, and authorized LeetCode observations with independent TTLs. GitHub checks the current public repository list and default-branch heads. Repository analysis has its own TTL and keys include the repository identity, commit, and tree. Every key includes the candidate, platform account revision, refresh generation, and the relevant schema version. The candidate execution lease serializes cache fills across workers.

An admitted `forceRefresh` run creates a new cache generation in PostgreSQL. Future runs use that generation even if Redis was unavailable during the refresh. Account updates and relinks change the account revision. The worker validates that revision before writing evidence and again before scoring. Cache hits keep their original observation and scan timestamps and receive run-scoped evidence IDs.

The cache stores allowlisted observations and provenance. Credentials, raw API bodies, source blobs, profile names, and repository descriptions stay outside the cache. Cache errors fall back to guarded upstream collection. Consent, candidate admission, cooldowns, upstream rate limits, and deployment verification still apply. The cache uses a separate Redis client with short command timeouts and defaults to the existing Redis URL. Cache TTLs and the optional cache Redis URL are listed in [.env.example](../.env.example).

The API integration suite runs two Vitest workers. Local measurements after the interruption showed peak PostgreSQL sessions fall from 40 to 18 and observed lock waiters from two to zero. Both benchmark runs passed. Earlier timeouts did not reproduce, and assertion and timeout settings were preserved.
