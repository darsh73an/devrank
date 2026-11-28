# DevRank — 30-Day Execution Progress

**Current Day:** Day 11

**Overall Status:** In Progress

## Milestone Tracker

| Day | Milestone | Status | 
| ----- | ----- | ----- | 
| 1 | Monorepo Scaffold & Local Infrastructure (Postgres + Redis) | COMPLETED | 
| 2 | Core Prisma Schema (Users, Profiles, Platforms & Consent) | COMPLETED | 
| 3 | Assessment, Job Posting & Pipeline Prisma Models + 4-Role Seed | COMPLETED | 
| 4 | Shared Contracts Part 1 (Common, Roles, Auth, Candidate & Consent) | COMPLETED | 
| 5 | Shared Contracts Part 2 (Evidence, Scoring, AI & Recruiter Pipeline) | COMPLETED |
| 6 | Express Clerk Auth, RBAC Middleware & `/api/v1/auth/me` | COMPLETED |
| 7 | Candidate Profile APIs & Admin Recruiter Invitation Management | COMPLETED |
| 8 | Developer Platform Linking & Manual Fallback APIs | COMPLETED |
| 9 | Platform Ownership Verification & GitHub Cross-Link Auto-Verification | COMPLETED |
| 10 | Granular Consent, Privacy Controls & Immediate Revocation Enforcement | COMPLETED |
| 11 | GitHub Evidence Fetcher, Repository Analyzer & Engineering Depth Signals | COMPLETED |
| 12 | Schema-Guarded Codeforces & LeetCode Fetchers | NOT STARTED | 
| 13 | 4-Role Repository Technical Signal Scanner (Part 1: Signals) | NOT STARTED | 
| 14 | Repository Scanner (Part 2: Quality Filters & Deduplication) | NOT STARTED | 
| 15 | SSRF-Safe Deployment URL Verifier | NOT STARTED | 
| 16 | Deterministic Scoring Engine (Part 1: Component Evaluators) | NOT STARTED | 
| 17 | Deterministic Scoring Engine (Part 2: DB Rules, `Insufficient Data` & Snapshots) | NOT STARTED | 
| 18 | Redis & BullMQ Background Pipeline | NOT STARTED | 
| 19 | Candidate Pipeline Trigger & Status Polling APIs | NOT STARTED | 
| 20 | Redis External API & Repo Analysis Caching | NOT STARTED | 
| 21 | Grounded AI Feedback Report Service | NOT STARTED | 
| 22 | Prompt-Injection-Safe AI Code Analysis Service | NOT STARTED | 
| 23 | Candidate Report & Evidence Inspection APIs | NOT STARTED | 
| 24 | Recruiter Job Postings, Discovery & CSV Export APIs | NOT STARTED | 
| 25 | Recruiter Comparison, Interview Stages & Outcome Calibration APIs | NOT STARTED | 
| 26 | Next.js App Foundation, Clerk Auth & Role Layouts | NOT STARTED | 
| 27 | Candidate Onboarding, Multi-Platform Verification & Consent UI | NOT STARTED | 
| 28 | Candidate Collection Progress, Scorecard & Report UI | NOT STARTED | 
| 29 | Recruiter Job Postings, Discovery, Comparison & Pipeline UI | NOT STARTED | 
| 30 | End-to-End Integration, Security & Final Release Audit | NOT STARTED | 

### Agreed Roadmap Upgrades (Days 6–25)
- **Auth, Verification & Privacy (Days 6, 9, 10):** Clerk GitHub OAuth auto-verification, Clerk user-sync webhook, verified GitHub profile/README cross-link auto-verification, and immediate discovery hide/purge upon consent revocation.
- **Scanning & Security (Days 13–15):** Tests/CI/Docker depth weighting, fork/toy-repo filtering and scan caps, and DNS-level private/metadata IP SSRF blocking across redirects.
- **Scoring, Queue & AI Safety (Days 16–18, 21–22):** Run-over-run score diffs, raw README stripping before LLM prompts, evidence-hash feedback caching with deterministic fallback, per-candidate BullMQ locks, rate-limit backoff, and collection cooldowns.
- **Operations, Recruiter & Sharing Workflows (Days 19, 23–25):** Admin DLQ retry view, revocable shareable candidate scorecard links, recruiter blind-review toggle, explainable skill-overlap cards, and CSV pipeline export.

## Daily Execution Logs

*(Daily completion reports will be appended below as each day is verified.)*

## Day 11 — GitHub Evidence Fetcher, Repository Analyzer & Engineering Depth Signals
- **Status:** COMPLETED
- **Built:** Added an injectable worker collector for GitHub public profiles, owned repositories, repository languages, authored commit counts and dates, and a 90-day GraphQL contribution window. The HTTP client supports user OAuth credentials, `GITHUB_TOKEN` fallback, request timeouts, bounded retries, and GitHub rate-limit headers. The scanner skips forks, empty and trivial repositories, marks identical repository trees as duplicates, and checks source and config samples for tests, CI/CD, containers, linting, type checking, and documentation. The collector validates snapshots and repository evidence against the shared contracts.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (155 passed, including 15 worker tests with offline GitHub REST and GraphQL fixtures)
  - `npm run build`: PASS
- **Notes / Blockers:** The collector defaults to 10 repository scans with credentials and three without credentials. Each collection inspects at most three repository listing pages. Queue execution and database persistence are later milestones.

## Day 10 — Granular Consent, Privacy Controls & Immediate Revocation Enforcement
- **Status:** COMPLETED
- **Built:** Added candidate-only `GET` and `PUT /api/v1/candidate/consents` using the shared consent contracts. The four permissions default to denied, and updates record policy versions, grant and withdrawal times, and audit history in one transaction. Recruiter discovery reads the latest consent from PostgreSQL and rechecks previously selected candidate IDs so revocation takes effect on the next query. Added a transaction-scoped data collection consent guard using the same candidate lock as consent updates. Tests cover revocation, retained snapshots, access restrictions, invalid input, and concurrent writes.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (140 passed, 124 API and 16 contracts)
  - `npm run build`: PASS
- **Notes / Blockers:** Discovery cache and worker execution are later milestones. The roadmap requires blocking new collection after withdrawal and specifies a purge for discovery results. Existing assessment snapshots are retained.

## Day 9 — Platform Ownership Verification & GitHub Cross-Link Auto-Verification
- **Status:** COMPLETED
- **Built:** Added candidate-only `POST /api/v1/candidate/platforms/:platform/challenge` and `POST /api/v1/candidate/platforms/:platform/verify` for GitHub, LeetCode, Codeforces, Codewars, and AtCoder. Challenges use 30-minute tokens checked against public profile fields. Added `POST /api/v1/candidate/platforms/github/cross-links` to verify matching linked accounts from a verified GitHub account's public profile, social links, and profile README. Verification clears pending challenges, writes audit entries, rejects duplicate verified handles, and checks for account changes during external lookups. Added injectable fetchers and offline fixtures for each platform.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (124 passed, 108 API and 16 contracts)
  - `npm run build`: PASS
- **Notes / Blockers:** Granular consent and privacy enforcement were completed in Day 10. The verification tests use fixtures for upstream responses.

## Day 8 — Developer Platform Linking & Manual Fallback APIs
- **Status:** COMPLETED
- **Built:** Added candidate-only platform listing, linking, manual stats updates, and unlinking for all seven platforms. Handles and profile URLs normalize using the shared metadata. Account mutations are audited, collection methods follow platform defaults and the presence of manual stats, and changes to the linked handle clear verification and data tied to the previous handle. A matching Clerk GitHub identity keeps or grants verification. Added a PostgreSQL index enforcing case-insensitive uniqueness for verified accounts. Completed Day 7 profile deactivation with audited profile deletion, cascading cleanup, and support for fresh onboarding on the existing sign-in account.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (104 passed, 88 API and 16 contracts)
  - `npm run build`: PASS
  - `prisma migrate deploy`: PASS (local PostgreSQL)
- **Notes / Blockers:** None. Root builds, typechecks, and tests compile the shared contracts before dependent workspaces use them.

## Day 7 — Candidate Profile APIs & Admin Recruiter Invitation Management
- **Status:** COMPLETED
- **Built:** Added candidate-only profile reads and updates with shared-contract validation, support for all four developer roles, and transactional update auditing. Added admin-only recruiter invitation creation, paginated listing, and deletion with transactional auditing. Invitation deletion rejects accepted invitations, and redemption atomically claims the token. Added Supertest coverage for profile isolation and validation, authorization, invitation expiry and pagination, deletion, and end-to-end redemption.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (59 passed, 43 API and 16 contracts)
  - `npm run build`: PASS
- **Notes / Blockers:** This milestone follows the requested endpoint list. Candidate profile deactivation was completed with Day 8. Profile responses follow `CandidateProfileSchema`, which defines profile fields only.

## Day 6 — Clerk Authentication, User Sync, Onboarding & RBAC
- **Status:** COMPLETED
- **Built:** Linked `@devrank/contracts` into the API workspace and installed `@clerk/backend` and `svix`; added Clerk secret, publishable, JWT, and webhook keys to `.env.example`. Added request ID propagation, contract-shaped API error handling, injectable Clerk token/user resolution, database user sync with email linking, `requireAuth`, `requireRole`, and `requireOnboardingComplete`. Added `/api/v1/auth/me` and role onboarding with transactional candidate/recruiter setup, recruiter invitation validation and consumption, auto-verified GitHub account persistence, and audit logging. Added Svix-verified Clerk webhooks for user updates, GitHub account linking, and audited user deletion. Added API integration tests for auth errors, request IDs, role access, candidate and recruiter onboarding, invitation failures/reuse, GitHub verification, and webhook signature/update/delete behavior.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (32 passed: 16 `@devrank/api`, 16 `@devrank/contracts`)
  - `npm run build`: PASS
- **Notes / Blockers:** Test execution requires loopback and local PostgreSQL access. Ready for Day 7 (Candidate Profile & 4-Role Selection APIs).

## Day 5 — Shared Contracts Part 2 (Assessment, Evidence, Scoring, Feedback, Jobs, Pipeline & Admin)
- **Status:** COMPLETED
- **Built:** Implemented modular Part 2 Zod schemas, constants, and inferred TypeScript types in `packages/contracts/src/`: `assessment.ts` (`TriggerCollectionRunSchema`, `CollectionRunSchema`, `CollectionEventLogSchema`, `CollectionStatusResponseSchema`, `PlatformSnapshotSchema`, `PlatformSnapshotSummarySchema`, `RepositoryDetectedSignalsSchema`, `RepositoryEvidenceSchema`, `DeploymentVerificationSchema`), `scoring.ts` (`ConfidenceLevelSchema`, `ScoringWeightsSchema` with `0.001` sum tolerance, `ScoringThresholdsSchema`, `MinEvidenceRulesSchema`, `RoleScoringRuleSchema`, `UpdateRoleScoringRuleSchema`, `ScoreComponentItemSchema`, `CandidateEvidenceSummarySchema`, `CandidateScoreSchema`, `GroundingCitationSchema`, `FeedbackActionItemSchema`, `FeedbackReportSchema`, `CandidateAssessmentReportSchema`), `jobs.ts` (`JobStatusSchema`, `CreateJobPostingSchema`, `UpdateJobPostingSchema`, `JobPostingQuerySchema`, `JobPostingSchema`, `CandidateDiscoveryQuerySchema`, `CandidateDiscoveryItemSchema`), `pipeline.ts` (`PipelineStageSchema`, `PIPELINE_STAGE_METADATA`, `CreatePipelineEntrySchema`, `UpdatePipelineEntrySchema`, `PipelineEntrySchema`), and `admin.ts` (`AuditLogSchema`, `AuditLogQuerySchema`, `AdminUserQuerySchema`, `AdminUserSummarySchema`). Re-exported all Part 1 and Part 2 modules from `packages/contracts/src/index.ts`, verified `@devrank/contracts` workspace imports, and added unit tests in `packages/contracts/test/contracts-part2.test.ts`.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (25 passed: 9 `@devrank/api`, 16 `@devrank/contracts`)
  - `npm run build`: PASS
- **Notes / Blockers:** Ready for Day 6 (Express Clerk Auth, RBAC Middleware & `/api/v1/auth/me`).

## Day 4 — Shared Contracts Part 1 (Common, Roles, Auth, Candidate & Consent)
- **Status:** COMPLETED
- **Built:** Added `zod` (`4.6.7`) and `vitest` (`5.1.2`) to `packages/contracts/package.json` with `packages/contracts/vitest.config.mts`. Implemented modular Zod schemas, metadata constants, and inferred TypeScript types in `packages/contracts/src/common.ts` (API success/error envelopes, error codes, pagination, health/readiness, trimmed strings, CUID/ID, ISO datetime, strict HTTP/HTTPS URLs), `roles.ts` (`UserRole`, `DeveloperRole` + `DEVELOPER_ROLE_METADATA`, `ExperienceLevel` + `EXPERIENCE_LEVEL_METADATA`, `Platform` + `PLATFORM_METADATA`, `CollectionMethod`, `CollectionStatus`), `auth.ts` (role selection, recruiter invitations, `/api/v1/auth/me` DTO), `candidate.ts` (profile update/DTO with max 5 deployment URLs, `ManualPlatformStatsSchema`, handle validation, platform linking, verification challenge, `PlatformAccountSchema`), and `consent.ts` (`ConsentPurposeSchema`, `CONSENT_PURPOSE_METADATA`, `CONSENT_POLICY_VERSION`, independent consent updates, consent records/state DTOs). Re-exported all modules from `packages/contracts/src/index.ts` and added unit tests in `packages/contracts/test/contracts.test.ts`.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (17 passed: 9 `@devrank/api`, 8 `@devrank/contracts`)
  - `npm run build`: PASS
- **Notes / Blockers:** Ready for Day 5 (Shared Contracts Part 2).

## Day 3 — Assessment, Job Posting & Pipeline Prisma Models + 4-Role Seed
- **Status:** COMPLETED
- **Built:** Extended `apps/api/prisma/schema.prisma` with `JobStatus` and `PipelineStage` enums plus `CollectionRun`, `PlatformSnapshot`, `RepositoryEvidence`, `DeploymentVerification`, `RoleScoringRule`, `CandidateScore`, `FeedbackReport`, `JobPosting`, `PipelineEntry`, and `AuditLog` models, bidirectional relations on `User`, `CandidateProfile`, and `RecruiterProfile`, indexes, unique constraints, and cascade/set-null delete rules. Added migration `20261127013410_add_assessment_and_pipeline_models`, exported the shared `pg` pool in `apps/api/src/db.ts`, configured `migrations.seed` in `apps/api/prisma.config.ts`, implemented idempotent `apps/api/prisma/seed.ts` for all 4 `RoleScoringRule` entries (`sde`, `frontend`, `backend`, `full_stack`) and sample `admin`/`recruiter`/`candidate` development records, and expanded `apps/api/test/api.test.ts`.
- **Verification:**
  - `npx prisma validate`: PASS
  - `npx prisma migrate dev --name add_assessment_and_pipeline_models`: PASS
  - `npx prisma generate`: PASS
  - `npx prisma db seed` (run twice): PASS (idempotent, clean exit)
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (9 passed)
  - `npm run build`: PASS
- **Notes / Blockers:** Ready for Day 4 (Shared Contracts Part 1).

## Day 2 — Core Prisma Schema (Users, Profiles, Platforms & Consent)
- **Status:** COMPLETED
- **Built:** Added Prisma 7 with PostgreSQL adapter/configuration, the core enums and six relational models, seven supported platforms, profile deployment/experience fields, and platform collection methods. The API exports the generated client for the worker and exposes a Prisma-backed `GET /ready`. Added Vitest/Supertest checks for `/health`, `/ready`, all platform values, profile fields, collection methods, and unique constraints. Added core and expansion migrations. Docker Compose, `.env.example`, and local `.env` use PostgreSQL port 55432 and Redis port 56379.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (6 passed)
  - `npm run build`: PASS
  - `prisma validate`: PASS
  - `prisma generate`: PASS
  - PostgreSQL migration: PASS
  - `docker compose up -d`: PASS
  - PostgreSQL `pg_isready` on 55432: PASS
  - Redis `redis-cli -p 56379 ping`: PASS (`PONG`)
- **Notes / Blockers:** Day 2 remains the current day; Day 3 has not started.

## Day 1 — Monorepo Scaffold & Local Infrastructure
- **Status:** COMPLETED
- **Built:** Initialized the root npm workspaces for `apps/web`, `apps/api`, `apps/worker`, and `packages/contracts`; added shared TypeScript, ESLint, Prettier, environment, and ignore configuration; scaffolded the Next.js App Router UI, Express API, worker entrypoint, and contracts package; added PostgreSQL 16 and Redis 7 Compose services and `docs/ARCHITECTURE.md`.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (no tests defined yet)
  - `npm run build`: PASS
  - `GET /health`: PASS (`{"status":"ok"}`)
  - PostgreSQL 16: PASS (container healthy; `pg_isready` accepts connections)
  - Redis 7: PASS (container healthy; `redis-cli ping` returns `PONG`)
- **Notes / Blockers:** `npm install` reported 2 dependency advisories (1 moderate, 1 high); no install or build failure.
