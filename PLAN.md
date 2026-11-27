# DevRank — 30-Day Development Execution Plan

**Document:** `PLAN.md`  
**Project:** DevRank  
**Duration:** 30 Focused Development Days (Sized for Coding Agent Session Limits)  
**Execution Agent:** Codex / Antigravity (`agy`)  
**Execution Mode:** Inspect → Implement → Test → Fix → Report

---

## 1. Execution Objective & Principles

Build DevRank cleanly from scratch as a modular TypeScript monorepo incorporating 4-role evaluation (`sde`, `frontend`, `backend`, `full_stack`), multi-platform ownership verification, resilient caching/fallbacks, and recruiter job/pipeline workflows. Every day is scoped to a single, self-contained milestone that can be implemented, tested, and verified within one coding-agent session.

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
| **Phase 5: AI & Recruiter Pipeline** | Days 21–25 | AI feedback & prompt-safe code analysis, Recruiter job postings, discovery, comparison & interview stages |
| **Phase 6: Frontend & Final Audit** | Days 26–30 | Next.js shell, Candidate UI, Recruiter job/pipeline UI, E2E/security verification, Release audit |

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
- Extend `apps/api/prisma/schema.prisma` with `EvidenceItem`, `ScoringRule`, `ScoreSnapshot`, `FeedbackReport`, `CodeAnalysisReport`, `CandidateComparison`, `JobPosting`, `CandidateApplication` (with interview stage tracking), `RecruiterDecision`, `CollectionJob`, and `CollectionEvent`.
- Write `apps/api/prisma/seed.ts` seeding versioned `ScoringRule` rows for all **4 roles** (`sde`, `frontend`, `backend`, `full_stack`).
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
- Integrate `@clerk/express` and CORS in `apps/api`.
- Implement `requireAuth` and `requireRole(...roles)` middleware using standard `@devrank/contracts` error envelopes.
- Implement `GET /api/v1/auth/me` (links pre-seeded recruiter/invited user by email or auto-provisions `candidate` + `CandidateProfile`).
- **Verify:** Supertest tests verify `401` unauthenticated, `403` wrong role, auto-provisioning, and recruiter linking.

### Day 7 — Candidate Profile & 4-Role Selection APIs
- Implement `GET /api/v1/candidate/profile`, `PUT /api/v1/candidate/profile` (supporting all 4 target roles validated against `ScoringRule`), and `DELETE /api/v1/candidate/profile` (deactivation/deletion).
- **Verify:** Supertest tests cover CRUD, role validation across all 4 roles, and candidate data isolation.

### Day 8 — Developer Platform Linking & Manual Fallback APIs
- Implement `PUT /api/v1/candidate/platforms` for GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef handle/URL normalization and validation; implement `POST /api/v1/candidate/platforms/:platform/manual` for structured self-reported stats.
- **Verify:** Supertest tests cover valid linking, invalid handles, duplicate accounts, and manual fallback persistence.

### Day 9 — Granular Candidate Consent & Privacy Enforcement
- Implement `GET /api/v1/candidate/consent` and `PUT /api/v1/candidate/consent` supporting 4 independent timestamped, policy-versioned permissions: `data_collection`, `recruiter_discovery`, `recruiter_outreach`, and `contact_sharing`, plus withdrawal audit history.
- **Verify:** Supertest tests verify consent independence, withdrawal enforcement, and blocking collection without `data_collection` consent.

### Day 10 — Multi-Platform Ownership Verification
- Implement `POST /api/v1/verification/:platform/challenge` (generates time-limited verification token) and `POST /api/v1/verification/:platform/verify` for ownership checks on supported platforms; persist verification state on seven-platform `PlatformAccount` rows.
- **Verify:** Vitest + Supertest tests cover the seven platform account types and supported verification flows, wrong tokens, expired challenges, and external API failure handling.

---

## PHASE 3 — FETCHERS, 4-ROLE SCANNER & SECURITY (DAYS 11–15)

### Day 11 — Authenticated GitHub REST API Fetcher
- Implement GitHub collector supporting authenticated `GITHUB_TOKEN` headers (5,000 req/hr), public profile, non-fork repositories, languages, commit/activity metadata, timeouts, exponential backoff retries, rate-limit handling, and normalized `EvidenceItem` output.
- **Verify:** Unit tests cover valid profiles, empty accounts, rate limits (`403`/`429`), timeouts, and malformed payloads.

### Day 12 — Schema-Guarded Codeforces & LeetCode Fetchers
- Implement official Codeforces API fetcher and Zod-guarded LeetCode GraphQL fetcher that automatically flags `manualFallbackRequired: true` if LeetCode GraphQL schema changes, times out, or blocks requests.
- **Verify:** Unit tests cover valid responses, missing users, GraphQL schema drift, and automatic fallback flagging.

### Day 13 — 4-Role Repository Technical Signal Scanner (Part 1: Signals)
- Implement repository scanner detecting signals for all 4 roles (`sde`, `frontend`, `backend`, `full_stack`): Frontend frameworks (`React`, `Next.js`, `Vue`, `Angular`), Backend frameworks (`Express`, `NestJS`, `FastAPI`, `Django`, `Spring`), API route patterns, Database schemas/migrations (`Prisma`, SQL migrations), Testing suites, Docker configs, and project documentation across root and monorepo paths.
- **Verify:** Fixture tests verify accurate signal detection across frontend, backend, full-stack, DB, Docker, and monorepo fixtures.

### Day 14 — Repository Scanner (Part 2: Quality Filters & Deduplication)
- Add fork/empty repo filtering, trivial/misleading file rejection, repository scanning caps, and deterministic evidence deduplication keys.
- **Verify:** Fixture tests verify empty repos, forks, and dummy files produce zero false-positive evidence.

### Day 15 — SSRF-Safe Deployment URL Verifier
- Implement deployment URL verifier enforcing `http`/`https` only, DNS resolution checks blocking loopback, private IPv4/IPv6, link-local, and cloud metadata IPs (`169.254.169.254`), hop-by-hop redirect revalidation (max 3 redirects), and strict timeouts.
- **Verify:** Security tests verify localhost, private IPs, metadata endpoints, redirect-to-private attacks, and redirect loops are all blocked.

---

## PHASE 4 — SCORING, QUEUE & CACHING (DAYS 16–20)

### Day 16 — Deterministic Scoring Engine (Part 1: Component Evaluators)
- Implement pure, deterministic component scorers (`0–100`) covering all 4 roles (Coding Profile, Project Depth, GitHub Activity, Framework Repos, Deployed Projects, API Projects, Database Evidence, Testing & Docker) plus `Data Trust Score` (`fetched`/`verified` vs `self_reported`).
- **Verify:** Unit tests verify exact component scores and Data Trust ratios across mixed fetched/verified/manual evidence.

### Day 17 — Deterministic Scoring Engine (Part 2: DB Rules, `Insufficient Data` & Snapshots)
- Load active `ScoringRule` weights dynamically from PostgreSQL for all 4 roles, apply optional weight redistribution, emit `Insufficient Data` when baseline platform evidence is missing, enforce required-component `Trainable` caps, classify `Ready` / `Trainable` / `Needs Growth` / `Insufficient Data`, and persist immutable `ScoreSnapshot` records.
- **Verify:** Unit tests cover all 4 roles, `Insufficient Data` cases, missing required components, boundary scores, and deterministic repeatability.

### Day 18 — Redis & BullMQ Background Pipeline
- Configure BullMQ queues and worker orchestration in `apps/worker` (`pending` → `collecting` → `scanning` → `scoring` → `generating_feedback` → `done` / `failed`), idempotent job keys, exponential retries, `CollectionEvent` logging, and graceful shutdown.
- **Verify:** Integration tests verify job state transitions, duplicate job prevention, retry recovery, and failure persistence.

### Day 19 — Candidate Pipeline Trigger & Status Polling APIs
- Implement `POST /api/v1/candidate/collect` (validates `data_collection` consent and enqueues BullMQ pipeline) and `GET /api/v1/candidate/status` (returns latest `CollectionJob` status, progress percentage, manual-fallback prompts, and ordered `CollectionEvent` logs).
- **Verify:** Supertest tests verify consent enforcement (`403` without consent), job creation, and status polling responses.

### Day 20 — Redis External API & Repo Analysis Caching
- Implement Redis caching layer with per-platform/per-repo TTLs, candidate-scoped cache keys, forced refresh flag (`forceRefresh`), and fail-open fallback when Redis is temporarily unavailable.
- **Verify:** Tests verify cache hits, TTL expiry, forced refresh invalidation, candidate isolation, and Redis-down resilience.

---

## PHASE 5 — AI & RECRUITER PIPELINE (DAYS 21–25)

### Day 21 — Grounded AI Feedback Report Service
- Integrate OpenAI API structured JSON generation to produce candidate strengths, skill gaps, next steps, and role summary strictly from stored `ScoreSnapshot` and `EvidenceItem` records, validated with `@devrank/contracts` and backed by a deterministic template fallback.
- **Verify:** Tests verify valid AI output, schema rejection on malformed JSON, prompt guardrails (scores unchanged), and fallback execution when API key is missing/failing.

### Day 22 — Prompt-Injection-Safe AI Code Analysis Service
- Build repository code analyzer selecting bounded, meaningful source/test files, wrapping untrusted repo content in strict delimiters so repo text cannot override instructions, validating structured output, and providing deterministic fallback insights.
- **Verify:** Tests verify representative repos, large/empty files, prompt-injection strings inside repo files, and fallback behavior.

### Day 23 — Candidate Report & Evidence Inspection APIs
- Implement `GET /api/v1/report` and `GET /api/v1/candidate/evidence` returning the latest `ScoreSnapshot`, `FeedbackReport`, `CodeAnalysisReport`, provenance/verification labels, and missing evidence items.
- **Verify:** Supertest tests verify complete report payloads and isolation between candidates.

### Day 24 — Recruiter Job Postings, Discovery & CSV Export APIs
- Implement `POST/GET /api/v1/recruiter/jobs` (role-specific job postings), `GET /api/v1/recruiter/candidates` (enforcing `recruiter_discovery` opt-in, role/score/trust/readiness/verification filters, pagination), `GET /api/v1/recruiter/candidates/:id` (masking contact details unless `contact_sharing` is granted), and `GET /api/v1/recruiter/candidates/export.csv`.
- **Verify:** Supertest tests verify job posting creation, consent filtering, contact masking, and CSV export.

### Day 25 — Recruiter Comparison, Interview Stages & Outcome Calibration APIs
- Implement `POST /api/v1/recruiter/compare` (same-role multi-candidate score/gap breakdown + grounded AI comparison summary), `POST /api/v1/recruiter/candidates/:id/decision` + stage updates (`applied`, `screening`, `interview`, `offer`, `hired`, `rejected`), and `GET /api/v1/recruiter/calibration` (correlating `ScoreSnapshot` components with recorded recruiter outcomes).
- **Verify:** Supertest tests verify same-role validation, stage/decision audit history, and outcome calibration metrics.

---

## PHASE 6 — FRONTEND & FINAL RELEASE AUDIT (DAYS 26–30)

### Day 26 — Next.js App Foundation, Clerk Auth & Role Layouts
- Configure `@clerk/nextjs`, Tailwind UI primitives, typed API client using `@devrank/contracts`, public landing page, auth pages, and role-aware navigation separating `/candidate/*` and `/recruiter/*` layouts.
- **Verify:** Role-based route protection and production `next build` succeed.

### Day 27 — Candidate Onboarding, Multi-Platform Verification & Consent UI
- Build candidate onboarding wizard: 4-role selector (`SDE`, `Frontend`, `Backend`, `Full Stack`), linking for GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef, supported token-based ownership verification, manual fallback modal, and granular privacy toggles.
- **Verify:** Component/integration tests verify form validation, consent toggles, and verification state updates.

### Day 28 — Candidate Collection Progress, Scorecard & Report UI
- Build live collection progress tracker (polling `/api/v1/candidate/status` with automatic manual-fallback prompts), Developer & Data Trust Scorecards, Readiness/`Insufficient Data` badge, component breakdown bars, skill gaps, evidence audit drawer, and AI feedback + code analysis views.
- **Verify:** UI tests verify loading/polling states, manual fallback triggers, and report rendering.

### Day 29 — Recruiter Job Postings, Discovery, Comparison & Pipeline UI
- Build recruiter dashboard with job posting manager, candidate discovery filters, CSV export button, candidate dossier view, side-by-side comparison view with AI summary, and interview stage + decision panel with history.
- **Verify:** UI tests verify job posting workflows, filter queries, comparison selection, and decision submission.

### Day 30 — End-to-End Integration, Security & Final Release Audit
- Seed realistic candidate/recruiter/job demo data, verify full candidate and recruiter end-to-end flows against live PostgreSQL and Redis, audit secret redaction/SSRF/consent rules, update `docs/ARCHITECTURE.md` and `README.md`, and run all final quality checks.
- **Verify:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` all pass with a clean Git tree.

---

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
