# 🚀 DevRank — AI-Powered Developer Evaluation & Recruitment Platform

**Evaluate developer skills. Discover talent. Make better hiring decisions.**

DevRank is an AI-powered developer evaluation and recruitment platform that helps recruiters assess developers using their coding profiles, GitHub activity, and repository evidence.

DevRank is designed to collect technical signals asynchronously, evaluate candidates with deterministic, database-driven rules across four developer roles, and generate grounded AI feedback on strengths, skill gaps, and next steps. The recruiter workflow covers role-specific job postings, candidate discovery, comparison, decisions, and interview stages.

## Implementation Status

Through Day 12, DevRank has Clerk-backed authentication and role onboarding APIs, candidate profile and platform linking APIs, manual stats entry, supported ownership checks, backend consent controls, and GitHub, Codeforces, and LeetCode collectors. Candidates can already save deployment URLs through the profile API. The complete onboarding UI, optional resume upload, deployment verification, collection pipeline, scoring, AI feedback, and recruiter workflows are scheduled in the [30-day roadmap](PLAN.md). See [execution progress](PROGRESS.md) for shipped milestones and verification results.

## ✨ Key Features

### 👨‍💻 Candidate Features
- **4-Role Evaluation:** Candidates can select `SDE`, `Frontend`, `Backend`, or `Full Stack` through the profile API. Role-specific evaluation is planned.
- **Seven-Platform Integration & Verified Ownership:** Connect GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks, and CodeChef profiles; collection can be automatic, manual, or hybrid, with **GitHub OAuth auto-verification** (via Clerk), **GitHub profile/README cross-link verification**, and bio-token ownership challenges.
- **Asynchronous Data Collection (planned):** Redis and BullMQ workers will orchestrate coding evidence collection and repository analysis with per-candidate locks, cooldowns, rate-limit backoff, fork and toy-repo filtering, and CI, testing, and Docker signals.
- **Manual Fallback:** The manual stats API accepts structured entries. The LeetCode collector flags when manual entry is required, and the planned UI will use that flag to prompt candidates.
- **Developer Score & Insufficient Data Protection (planned):** Receive a deterministic role-specific score and run-over-run score diffs. Optional weight redistribution and `Insufficient Data` protect candidates when platform evidence is missing.
- **Data Trust Score (planned):** A separate metric will show the proportion of evidence obtained from external APIs and verified accounts versus self-reported manual entry.
- **Privacy & Scorecard Sharing:** The backend supports independent permissions for data collection, recruiter discovery, outreach, and contact sharing. Revocable scorecard links and resume sharing controls are planned.

### 🏢 Recruiter Features (planned)
- **Job Postings & Pipeline Stages:** Create open role postings, associate candidates, and track interview stages (`shortlisted`, `screening`, `interview`, `offer`, `hired`, `rejected`).
- **Candidate Discovery, Blind-Review Mode & Filtering:** Explore opted-in candidates filtered by target role, developer score, data trust score, readiness, and verification status, with an optional **blind-review mode** that masks identifying details and surfaces explainable skill-overlap cards.
- **Assessment Reports & Evidence Audit:** Inspect detailed candidate score breakdowns, repository signals, and skill gaps.
- **Side-by-Side Candidate Comparison:** Compare multiple candidates applying for the same role with AI-assisted comparison summaries.
- **Recruitment Decisions & Outcome Calibration:** Record `accept`, `reject`, or `interview` decisions with recruiter notes, audit history, and immutable score snapshots for outcome analysis.
- **CSV Export:** Export filtered candidate shortlists and job pipeline entries for offline review.

### 🤖 AI-Powered Capabilities (planned)
- Generate personalized candidate feedback and improvement steps using sanitized, evidence-only inputs (raw README text is stripped before LLM prompts) and evidence-hash caching with deterministic fallback.
- Summarize repository architecture, testing, CI, and Docker maintainability signals inside strict prompt-injection delimiters.
- Summarize candidate comparisons for recruiters.

**Important:** AI never assigns or modifies Developer Scores. Numerical scores are calculated strictly by the deterministic scoring engine, and AI explains stored assessment evidence.

## 🔄 Candidate Journey (planned end to end)

Login → Role selection → Profile setup → Coding platform linking → Ownership verification → Optional resume upload → Optional live project links → Consent → Evaluation → Scorecard → AI feedback → Recruiter discovery.

Candidates sign in with Clerk, choose a target developer role, and verify ownership of linked accounts where supported. They can skip the resume and live project link steps. Evaluation requires data collection consent. Candidates can review the scorecard and AI feedback independently of their choice to opt in to recruiter discovery.

### Optional PDF Resume (planned)

Day 23 covers secure PDF upload and deletion. Day 27 adds the optional upload step to onboarding. Resumes will be private by default. Recruiter access will require explicit resume-sharing permission, separate from recruiter discovery and data collection consent. Candidates can revoke sharing at any time.

The resume provides supplementary professional context only. It has no direct impact on numerical scores, and skipping the upload carries no penalty.

## 🎯 Supported Developer Roles & Weights

PostgreSQL stores the four role configurations in versioned `RoleScoringRule` records. The planned scoring engine will use these weights.

| Developer Role | Key | Primary Evaluation Focus |
|---|---|---|
| Software Development Engineer | `sde` | Coding Profile (40%), Project Depth (25%), Testing & Docker (20%), GitHub Activity (15%) |
| Frontend Developer | `frontend` | Framework Repos (25%), Deployed UI (25%), Project Depth (20%), GitHub Activity (15%), Coding Profile (15%) |
| Backend Developer | `backend` | API Projects (25%), Project Depth (15%), Database Evidence (15%), Testing & Docker (15%), GitHub Activity (15%), Coding Profile (15%) |
| Full Stack Developer | `full_stack` | Framework Repos (20%), API Projects (20%), Deployed Projects (15%), Project Depth (15%), Database Evidence (10%), Testing & Docker (10%), Coding Profile (10%) |

### Readiness Levels & Missing Data Handling (planned)

| Condition / Score | Readiness |
|---|---|
| Missing core platform data required to evaluate | `Insufficient Data` |
| 75–100 (all required components present) | `Ready` |
| 50–74.9 (or >=75 with a missing required component) | `Trainable` |
| Below 50 (with sufficient baseline data) | `Needs Growth` |

- **Optional Weight Redistribution:** Missing *optional* components redistribute their weight proportionally across available components so missing secondary signals do not unfairly penalize candidates.
- **Required Components:** Missing *required* components score `0` (no redistribution) and cap Readiness at `Trainable`.

### Data Trust Score (planned)
Communicates the proportion of collected evidence obtained through external APIs/scanners (`fetched`) and bio-token checks (`verified`) versus manual self-reporting (`self_reported`).

## 🔐 Candidate Privacy & Recruiter Visibility

Data collection consent and recruiter visibility consent are strictly independent permissions enforced at the backend:
- Providing GitHub or coding profiles never automatically exposes a candidate to recruiters.
- Recruiter discovery requires explicit opt-in (`recruiter_discovery`).
- Recruiter outreach and contact info sharing require separate opt-in permissions.
- Withdrawal of visibility consent immediately excludes candidates from discovery queries. Purging cached discovery entries is planned with discovery caching.
- Planned **blind-review mode** will hide identifying details. Planned **shareable scorecard links** will let candidates grant and revoke public access to a scorecard.

## 🏗️ Target System Architecture

```text
                  ┌──────────────────────┐
                  │    Next.js Frontend  │
                  │  Candidate & Recruiter│
                  └──────────┬───────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │    Express REST API  │
                  │  Clerk Auth & RBAC   │
                  └──────────┬───────────┘
                             │
             ┌───────────────┼────────────────┐
             ▼               ▼                ▼
      ┌────────────┐  ┌──────────────┐  ┌──────────────┐
      │ Redis +    │  │ PostgreSQL   │  │ OpenAI API   │
      │ BullMQ     │  │ (Prisma ORM) │  │ (Grounded AI)│
      │ Worker     │  │              │  │              │
      └──────┬─────┘  └──────────────┘  └──────────────┘
             │
             ▼
      ┌────────────────────────────────────────┐
      │ Fetchers • 4-Role Scanner • SSRF Check │
      │ DB-Driven Deterministic Scoring Engine │
      └────────────────────────────────────────┘
```

## 🛠️ Technology Stack

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, with `@clerk/nextjs` planned for Day 26.
- **Backend:** Node.js, Express.js, TypeScript, `@clerk/backend`, Zod
- **Worker & Cache:** Redis and planned BullMQ orchestration (`@devrank/worker`).
- **Database & ORM:** PostgreSQL, Prisma ORM (`apps/api/prisma`)
- **External Integrations:** GitHub REST API (authenticated), Codeforces API, LeetCode GraphQL (schema-guarded + fallback), plus account records for Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef.
- **AI (planned):** OpenAI API (structured JSON and deterministic fallback).
- **Testing & Quality:** Vitest, Supertest, ESLint, Prettier

## Planned Day 30 Engineering Benchmarks

- **Redis caching** — Target at least 80% fewer external API calls for a warm-cache workload compared with an equivalent cold-cache workload.
- **Evaluation concurrency** — Target zero duplicate evaluation jobs when 100 concurrent requests attempt to evaluate the same candidate.

Day 30 will include reproducible benchmark procedures, actual measured results, and documented test conditions. [Day 30 release audit](PLAN.md#day-30--end-to-end-integration-security--final-release-audit)

## ⚠️ Known Considerations

- The LeetCode GraphQL collector requires authorized access and flags manual fallback when access is unavailable or the response schema changes.
- Bio-token verification confirms account control where supported; it does not establish authorship of every individual repository.
- Default role weights are initial baselines for review against recruiter hiring outcomes once outcome calibration is implemented.
