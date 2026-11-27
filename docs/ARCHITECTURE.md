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
