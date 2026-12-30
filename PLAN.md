# DevRank — 30-Day Development Execution Plan

**Document:** `PLAN.md`  
**Project:** DevRank  
**Duration:** 30 Focused Development Days (Sized for Coding Agent Session Limits)  
**Execution Agent:** Codex / Antigravity (`agy`)  
**Execution Mode:** Inspect → Implement → Test → Fix → Report

---

## 1. Execution Objective & Principles

Build DevRank cleanly from scratch as a modular TypeScript monorepo incorporating 4-role evaluation (`sde`, `frontend`, `backend`, `full_stack`), multi-platform ownership verification, resilient caching/fallbacks, and recruiter job/pipeline workflows. Every day is scoped to a single, self-contained milestone that can be implemented, tested, and verified within one coding-agent session.

The daily targets describe the roadmap. [PROGRESS.md](PROGRESS.md) records shipped scope and verification results.

### Planned Candidate Journey

Login → Role selection → Profile setup → Coding platform linking → Ownership verification → Optional resume upload → Optional live project links → Consent → Evaluation → Scorecard → AI feedback → Recruiter discovery.

Data collection consent gates evaluation. Recruiter discovery and resume sharing each require their own opt-in.

### Non-Negotiable Rules
1. Implement real, working functionality—no mock stubs in production paths.
2. Keep `packages/contracts`, `apps/api/prisma/schema.prisma`, `apps/api`, `apps/worker`, and `apps/web` strictly in sync.
3. Enforce candidate consent and RBAC on every backend endpoint.
4. AI never computes or alters numerical scores; all AI outputs validate against Zod schemas with a deterministic fallback.
5. Never mark a day `COMPLETED` in `PROGRESS.md` until `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` pass.

---

## 2. 30-Day Roadmap Overview

| Phase | Days | Focus |
|---|---|---|
| **Phase 1: Foundation & Contracts** | Days 1–5 | Monorepo, Docker (Postgres/Redis), Prisma schema/seed (4 roles + jobs), Shared Zod contracts |
| **Phase 2: Auth, Candidate & Verification** | Days 6–10 | Clerk auth/RBAC, Candidate profile and seven platforms (`github`, `leetcode`, `codeforces`, `codewars`, `atcoder`, `gfg`, `codechef`), consent permissions, supported ownership verification |
| **Phase 3: Fetchers, 4-Role Scanner & Security** | Days 11–15 | Authenticated GitHub and schema-guarded Codeforces/LeetCode fetchers, seven-platform account records, 4-role repo scanner, SSRF verifier |
| **Phase 4: Scoring, Queue & Caching** | Days 16–20 | DB-driven 4-role scoring engine (`Insufficient Data` + outcome tracking), BullMQ worker, Redis cache |
| **Phase 5: AI & Recruiter Pipeline** | Days 21–25 | AI feedback & prompt-safe code analysis, private resume management, recruiter job postings, discovery, comparison & interview stages |
| **Phase 6: Frontend & Final Audit** | Days 26–30 | Next.js shell, candidate onboarding with optional PDF resume and live project links, recruiter job/pipeline UI, E2E/security verification, release audit |

---

## PHASE 1 — FOUNDATION & CONTRACTS (DAYS 1–5)

### Day 1 — Monorepo Scaffold & Local Infrastructure
- Initialize Git, root `package.json` workspaces (`apps/web`, `apps/api`, `apps/worker`, `packages/contracts`), `tsconfig.base.json`, ESLint, Prettier, `.gitignore`, and `.env.example` (including `GITHUB_TOKEN` for higher rate limits).
- Scaffold minimal bootable apps (`apps/web` Next.js, `apps/api` Express with `/health`, `apps/worker`, `packages/contracts`).
- Create `docker-compose.yml` for PostgreSQL 16 and Redis 7, plus `docs/ARCHITECTURE.md`.
- **Verify:** Workspaces install, typecheck, lint, format, and build cleanly; Postgres and Redis containers start.

### Day 2 — Core Prisma Schema (Users, Profiles, Platforms & Consent)
- Create `apps/api/prisma/schema.prisma` with enums and models for `User`, `CandidateProfile` (including multiple deployment URLs, experience level, and portfolio URL), `RecruiterProfile`, `PlatformAccount` (all seven platforms, collection method, verification status/timestamps), `CandidateConsent`, and `RecruiterInvitation`.
- Configure Prisma Client generation in `apps/api/prisma` so both `@devrank/api` and `@devrank/worker` import it cleanly.
- **Verify:** `npx prisma validate`, `npx prisma generate`, initial migration applies to PostgreSQL, and `/ready` checks DB connectivity.

### Day 3 — Assessment, Job Posting & Pipeline Prisma Models + Idempotent Seed
- Extend `apps/api/prisma/schema.prisma` with `EvidenceItem`, `RoleScoringRule`, `ScoreSnapshot`, `FeedbackReport`, `CodeAnalysisReport`, `CandidateComparison`, `JobPosting`, `CandidateApplication` (with interview stage tracking), `RecruiterDecision`, `CollectionJob`, and `CollectionEvent`.
- Write `apps/api/prisma/seed.ts` seeding versioned `RoleScoringRule` rows for all **4 roles** (`sde`, `frontend`, `backend`, `full_stack`).
- **Verify:** Migration applies cleanly; running `npx prisma db seed` twice is idempotent; Vitest database smoke tests pass.

### Day 4 — Shared Contracts Part 1 (Common, Roles, Auth, Candidate & Consent)
- Implement Zod schemas and inferred TypeScript types in `packages/contracts/src/` for `common.ts` (error envelope, pagination, health), `roles.ts` (all 4 roles), `auth.ts`, `candidate.ts` (multi-platform verification & manual fallback), and `consent.ts`.
- **Verify:** Vitest unit tests cover valid/invalid payloads, enums, and URL/handle validation.

### Day 5 — Shared Contracts Part 2 (Evidence, Scoring, AI & Recruiter Pipeline)
- Implement Zod schemas in `packages/contracts/src/` for `evidence.ts`, `jobs.ts`, `scoring.ts` (including `Ready`, `Trainable`, `Needs Growth`, `Insufficient Data`), `report.ts` (AI feedback & code analysis), and `recruiter.ts` (job postings, filters, comparison, interview stages, decisions).
- Re-export all modules from `packages/contracts/src/index.ts`.
- **Verify:** Full contract Vitest suite and workspace builds pass.

---

## PHASE 2 — AUTH, CANDIDATE & VERIFICATION (DAYS 6–10)

### Day 6 — Express Clerk Auth, RBAC Middleware & `/api/v1/auth/me`
- Integrate `@clerk/backend` for Clerk authentication and configure CORS in `apps/api`.
- Implement `requireAuth` and `requireRole(...roles)` middleware using standard `@devrank/contracts` error envelopes.
- Implement `GET /api/v1/auth/me` (links pre-seeded recruiter/invited user by email or auto-provisions `candidate` + `CandidateProfile`, including **Clerk GitHub OAuth auto-verification** for connected GitHub accounts) and **Clerk user-sync webhook** (`POST /api/v1/webhooks/clerk`) with signature verification.
- **Verify:** Supertest tests verify `401` unauthenticated, `403` wrong role, auto-provisioning, GitHub OAuth auto-verification, webhook user sync, and recruiter linking.

### Day 7 — Candidate Profile & 4-Role Selection APIs
- Implement `GET /api/v1/candidate/profile` and `PUT /api/v1/candidate/profile` (supporting all 4 target roles). Profile deactivation via `DELETE /api/v1/candidate/profile` was delivered with Day 8.
- **Verify:** Supertest tests cover CRUD, role validation across all 4 roles, and candidate data isolation.

### Day 8 — Developer Platform Linking & Manual Fallback APIs
- Implement `PUT /api/v1/candidate/platforms` for GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef handle/URL normalization and validation; implement `POST /api/v1/candidate/platforms/:platform/manual` for structured self-reported stats.
- **Verify:** Supertest tests cover valid linking, invalid handles, duplicate accounts, and manual fallback persistence.

### Day 9 — Platform Ownership Verification & GitHub Cross-Link Auto-Verification
- Implement `POST /api/v1/candidate/platforms/:platform/challenge` (generates a time-limited verification token) and `POST /api/v1/candidate/platforms/:platform/verify` for supported platforms. Persist verification state on the linked `PlatformAccount`.
- Implement `POST /api/v1/candidate/platforms/github/cross-links` to verify matching developer accounts from a verified GitHub profile or profile README.
- **Verify:** Vitest and Supertest cover supported verification flows, wrong tokens, expired challenges, external API failures, and GitHub cross-link verification.

### Day 10 — Granular Consent, Privacy Controls & Immediate Revocation Enforcement
- Implement `GET /api/v1/candidate/consents` and `PUT /api/v1/candidate/consents` with four independent, timestamped, policy-versioned permissions (`data_collection`, `recruiter_discovery`, `recruiter_outreach`, and `contact_sharing`) and withdrawal audit history.
- Require `data_collection` consent before starting collection. Withdrawing `recruiter_discovery` immediately excludes the candidate from discovery queries. Purge cached discovery entries when discovery caching is added.
- **Verify:** Supertest covers consent independence, withdrawal, the collection consent guard, and immediate exclusion from discovery queries.

---

## PHASE 3 — FETCHERS, 4-ROLE SCANNER & SECURITY (DAYS 11–15)

### Day 11 — Authenticated GitHub REST API Fetcher
- Implement GitHub collector supporting authenticated `GITHUB_TOKEN` headers (5,000 req/hr), public profile, non-fork repositories, languages, commit/activity metadata, timeouts, exponential backoff retries, rate-limit handling, and normalized `EvidenceItem` output.
- **Verify:** Unit tests cover valid profiles, empty accounts, rate limits (`403`/`429`), timeouts, and malformed payloads.

### Day 12 — Schema-Guarded Codeforces & LeetCode Fetchers
- Implement the official Codeforces API fetcher and a Zod-guarded LeetCode GraphQL fetcher. Flag `manualFallbackRequired: true` when LeetCode access is unavailable or blocked, the request times out, or the schema changes.
- **Verify:** Unit tests cover valid responses, missing users, GraphQL schema drift, and automatic fallback flagging.

### Day 13 — 4-Role Repository Technical Signal Scanner (Part 1: Signals & Depth Weighting)
- Implement repository scanner detecting signals for all 4 roles (`sde`, `frontend`, `backend`, `full_stack`): Frontend frameworks (`React`, `Next.js`, `Vue`, `Angular`), Backend frameworks (`Express`, `NestJS`, `FastAPI`, `Django`, `Spring`), API route patterns, Database schemas/migrations (`Prisma`, SQL migrations), **tests/CI/Docker depth weighting** (GitHub Actions/CI configs, automated test suites, Dockerfiles/compose), and project documentation across root and monorepo paths.
- **Verify:** Fixture tests verify accurate signal detection and tests/CI/Docker depth scoring across frontend, backend, full-stack, DB, Docker, CI, and monorepo fixtures.

### Day 14 — Repository Scanner (Part 2: Fork/Toy-Repo Caps, Quality Filters & Deduplication)
- Add **fork/toy-repo caps** (filtering forks, empty/starter/trivial repos, and enforcing per-candidate repository scanning caps), trivial/misleading file rejection, and deterministic evidence deduplication keys.
- **Verify:** Fixture tests verify empty repos, forks, toy repos, capped lists, and dummy files produce zero false-positive evidence.

### Day 15 — DNS-Level SSRF-Safe Deployment URL Verifier
- Implement deployment URL verifier enforcing `http`/`https` only, **DNS-level private/metadata IP SSRF blocking** (resolving A/AAAA records pre-connect and rejecting loopback, private IPv4/IPv6, link-local, and cloud metadata IPs like `169.254.169.254`), hop-by-hop redirect revalidation (max 3 redirects), and strict timeouts.
- **Verify:** Security tests verify localhost, private IPs, DNS rebinding/private A/AAAA records, metadata endpoints, redirect-to-private attacks, and redirect loops are all blocked.

---

## PHASE 4 — SCORING, QUEUE & CACHING (DAYS 16–20)

### Day 16 — Deterministic Scoring Engine (Part 1: Evaluators & Run-Over-Run Diffs)
- Implement pure, deterministic component scorers (`0–100`) covering all 4 roles (Coding Profile, Project Depth, GitHub Activity, Framework Repos, Deployed Projects, API Projects, Database Evidence, **Testing/CI/Docker depth weighting**) plus `Data Trust Score` (`fetched`/`verified` vs `self_reported`) and **run-over-run score diffs** comparing current vs. prior `CandidateScore` snapshots.
- **Verify:** Unit tests verify exact component scores, Data Trust ratios across mixed evidence, and run-over-run score diffs.

### Day 17 — Deterministic Scoring Engine (Part 2: DB Rules, Sanitization & Feedback Caching)
- Load active `RoleScoringRule` weights dynamically from PostgreSQL for all 4 roles, apply optional weight redistribution, emit `Insufficient Data` when baseline platform evidence is missing, enforce required-component `Trainable` caps, classify `Ready` / `Trainable` / `Needs Growth` / `Insufficient Data`, and persist immutable `ScoreSnapshot` records.
- Implement prompt-safety **raw README stripping** before LLM prompt construction and **evidence-hash feedback caching + deterministic fallback** keys so unchanged evidence reuses cached feedback safely.
- **Verify:** Unit tests cover all 4 roles, `Insufficient Data` cases, missing required components, boundary scores, raw README stripping, evidence-hash cache hit/invalidation, and deterministic repeatability.

### Day 18 — Redis & BullMQ Background Pipeline (Locks, Backoff & Cooldowns)
- Configure BullMQ queues and worker orchestration in `apps/worker` (`pending` → `collecting` → `scanning` → `scoring` → `generating_feedback` → `done` / `failed`), **per-candidate BullMQ locks** preventing concurrent runs, **rate-limit backoff** with exponential retries, **collection cooldowns** preventing rapid re-trigger abuse, `CollectionEvent` logging, and graceful shutdown.
- **Verify:** Integration tests verify job state transitions, per-candidate lock contention, cooldown rejection, rate-limit backoff retries, and failure persistence.

### Day 19 — Candidate Pipeline Trigger, Status Polling & Admin DLQ Retry APIs
- Implement `POST /api/v1/candidate/collect` (validates `data_collection` consent, enforces collection cooldowns, and enqueues BullMQ pipeline) and `GET /api/v1/candidate/status` (returns latest `CollectionJob` status, progress percentage, manual-fallback prompts, and ordered `CollectionEvent` logs).
- Implement **admin DLQ retry view** (`GET /api/v1/admin/dlq` and `POST /api/v1/admin/dlq/:jobId/retry`) to inspect and replay failed/dead-lettered collection runs with audit logging.
- **Verify:** Supertest tests verify consent enforcement (`403` without consent), cooldown enforcement, job creation, status polling responses, and admin-only DLQ listing/retry.

### Day 20 — Redis External API & Repo Analysis Caching
- Implement Redis caching layer with per-platform/per-repo TTLs, candidate-scoped cache keys, forced refresh flag (`forceRefresh`), and fail-open fallback when Redis is temporarily unavailable.
- **Verify:** Tests verify cache hits, TTL expiry, forced refresh invalidation, candidate isolation, and Redis-down resilience.

---

## PHASE 5 — AI & RECRUITER PIPELINE (DAYS 21–25)

### Day 21 — Grounded AI Feedback Report Service
- Integrate OpenAI API structured JSON generation to produce candidate strengths, skill gaps, next steps, and role summary strictly from stored `ScoreSnapshot` and sanitized `EvidenceItem` records (with raw READMEs stripped before LLM prompts), validated with `@devrank/contracts`, **cached by evidence hash**, and backed by a **deterministic fallback**.
- **Verify:** Tests verify valid AI output, evidence-hash cache reuse, raw README exclusion, schema rejection on malformed JSON, prompt guardrails (scores unchanged), and fallback execution when API key is missing/failing.

### Day 22 — Prompt-Injection-Safe AI Code Analysis Service
- Build repository code analyzer selecting bounded, meaningful source/test files (stripping raw READMEs and untrusted prose before prompt assembly), wrapping untrusted repo content in strict delimiters so repo text cannot override instructions, validating structured output, and providing deterministic fallback insights.
- **Verify:** Tests verify representative repos, large/empty files, prompt-injection strings inside repo files, and fallback behavior.

### Day 23 — Candidate Report, Evidence Inspection, Shareable Scorecards & Secure Resume APIs
- Implement `GET /api/v1/report` and `GET /api/v1/candidate/evidence` returning the latest `ScoreSnapshot` (with run-over-run score diffs), `FeedbackReport`, `CodeAnalysisReport`, provenance/verification labels, and missing evidence items.
- Implement **revocable shareable candidate scorecard links** (`POST /api/v1/candidate/scorecard/share`, `DELETE /api/v1/candidate/scorecard/share`, and public read `GET /api/v1/public/scorecards/:token`).
- Add secure, candidate-owned PDF resume upload and deletion. Validate the size and file contents server-side before storing the PDF privately. Allow the candidate to grant and revoke explicit resume-sharing consent independently of recruiter discovery and data collection. On each read, require an authenticated owner or an eligible recruiter with active resume-sharing permission. Deletion removes the stored file and ends access. Public scorecard links provide access only to the scorecard.
- Use resumes only as supplementary professional context. Resume content and upload status have no direct impact on numerical scores, and a missing resume carries no penalty.
- **Verify:** Supertest tests verify complete report payloads, isolation between candidates, scorecard link creation, public read, and immediate 404/410 enforcement after revocation.
- **Resume verification:** Cover invalid and oversized PDFs, private-by-default storage, candidate isolation, explicit sharing and revocation, deletion, and exclusion from public scorecards. Verify identical scores for the same assessment evidence with or without a resume.

### Day 24 — Recruiter Job Postings, Discovery, Blind Review & CSV Export APIs
- Implement `POST/GET /api/v1/recruiter/jobs` (role-specific job postings), `GET /api/v1/recruiter/candidates` (enforcing `recruiter_discovery` opt-in, role/score/trust/readiness/verification filters, **recruiter blind-review toggle** masking PII/handles, **explainable skill-overlap cards**, and pagination), `GET /api/v1/recruiter/candidates/:id` (masking contact details unless `contact_sharing` is granted), and `GET /api/v1/recruiter/candidates/export.csv`.
- **Verify:** Supertest tests verify job posting creation, consent filtering, blind-review masking, skill-overlap payloads, contact masking, and CSV export.

### Day 25 — Recruiter Comparison, Interview Stages, Pipeline CSV Export & Calibration APIs
- Implement `POST /api/v1/recruiter/compare` (same-role multi-candidate score/gap breakdown, explainable skill-overlap cards, and grounded AI comparison summary), `POST /api/v1/recruiter/candidates/:id/decision` + stage updates (`shortlisted`, `screening`, `interview`, `offer`, `hired`, `rejected`), **CSV pipeline export** (`GET /api/v1/recruiter/jobs/:id/pipeline/export.csv`), and `GET /api/v1/recruiter/calibration` (correlating `ScoreSnapshot` components with recorded recruiter outcomes).
- **Verify:** Supertest tests verify same-role validation, stage/decision audit history, pipeline CSV export, and outcome calibration metrics.

---

## PHASE 6 — FRONTEND & FINAL RELEASE AUDIT (DAYS 26–30)

### Day 26 — Next.js App Foundation, Clerk Auth & Role Layouts
- Configure `@clerk/nextjs`, Tailwind UI primitives, typed API client using `@devrank/contracts`, public landing page, auth pages, and role-aware navigation separating `/candidate/*` and `/recruiter/*` layouts.
- **Verify:** Role-based route protection and production `next build` succeed.

### Day 27 — Candidate Onboarding, Verification, Resume Upload & Consent UI
- Build the signed-in candidate wizard in this order. Select a target role (`SDE`, `Frontend`, `Backend`, `Full Stack`), set up a profile, link coding platforms (GitHub, GitLab, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks (`gfg`), CodeChef and HackerRank), verify supported accounts, optionally upload a PDF resume, optionally add live project links, and review granular consent controls. Retain the manual fallback modal for platform stats.
- Integrate the Day 23 resume APIs for upload, validation feedback, and deletion. Make the resume and live project link steps skippable. Keep resume sharing off by default with a dedicated grant and revoke control.
- **Verify:** Component and integration tests cover form validation, verification state updates, upload and deletion, skipping either optional step, and independent consent controls.

### Day 28 — Candidate Collection Progress, Scorecard & Report UI
- Build live collection progress tracker (polling `/api/v1/candidate/status` with automatic manual-fallback prompts), Developer & Data Trust Scorecards, Readiness/`Insufficient Data` badge, component breakdown bars, skill gaps, evidence audit drawer, and AI feedback + code analysis views.
- **Verify:** UI tests verify loading/polling states, manual fallback triggers, and report rendering.

### Day 29 — Recruiter Job Postings, Discovery, Comparison & Pipeline UI
- Build recruiter dashboard with job posting manager, candidate discovery filters, CSV export button, candidate dossier view, side-by-side comparison view with AI summary, and interview stage + decision panel with history.
- **Verify:** UI tests verify job posting workflows, filter queries, comparison selection, and decision submission.

### Day 30 — End-to-End Integration, Security & Final Release Audit

- **Day 30 historical checkpoint.** All five mandatory checks passed with 502 tests at that revision. Nine migrations applied to a fresh local PostgreSQL database. Audited Clerk identity binding, role selection, recruiter ownership and candidate consent, outbound request safety, private documents, and advisory score isolation.
- **Redis caching target met.** Controlled equivalent workloads made 55 cold and 10 warm outbound HTTP requests, a reduction of 81.82%.
- **Evaluation concurrency target met.** 100 simultaneous requests admitted one evaluation. The other 99 received conflicts. One run, one BullMQ job and one execution were observed, with zero duplicates.
- **Release acceptance pending.** Days 26–30 still require configured Clerk accounts and live candidate/recruiter journeys, plus OpenAI provider verification for Day 30. The audit records test conditions, browser coverage, and remaining deployment prerequisites. [Day 30 audit](docs/RELEASE-AUDIT.md)

---

## Follow-up work after Day 30

### Evaluation recovery and appearance

- Recheck evaluation status when candidates enter the final setup step. Show the active run that blocks admission, refresh after a conflict and let candidates start again after completion or failure, subject to cooldowns.
- Report missing worker heartbeats on delayed runs. Reconcile unfinished runs with terminal queue jobs under the candidate lease and preserve previous assessments.
- Apply Midnight Bento and Misty Violet across public and signed-in screens. Verify theme persistence, keyboard navigation, responsive layouts and the home page's role weight preview.
- Record local verification in [PROGRESS.md](PROGRESS.md). Provider-backed release checks remain open.

## 3. Mandatory Daily Completion Report Format (For `PROGRESS.md`)

Append this report to `PROGRESS.md` after every completed day:

```markdown
## Day X — <Title>
- **Status:** COMPLETED | INCOMPLETE | BLOCKED
- **Built:** <concise summary of files and endpoints/components>
- **Verification:**
  - `npm run typecheck`: PASS/FAIL
  - `npm run lint`: PASS/FAIL
  - `npm run format:check`: PASS/FAIL
  - `npm test`: PASS/FAIL (<count> passed)
  - `npm run build`: PASS/FAIL
- **Notes / Blockers:** <none or specific blocker>
```
