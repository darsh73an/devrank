# 🚀 DevRank — AI-Powered Developer Evaluation & Recruitment Platform

**Evaluate developer skills. Discover talent. Make better hiring decisions.**

DevRank is an AI-powered developer evaluation and recruitment platform that helps recruiters assess developers using their coding profiles, GitHub activity, and repository evidence.

Candidates select their target developer role and connect their coding and development profiles. DevRank collects technical signals asynchronously via background workers, evaluates them using a deterministic, database-driven scoring engine across four developer roles, and uses AI to generate grounded feedback, identify skill gaps, and recommend improvements.

Recruiters can create role-specific job postings, discover opted-in candidates, compare candidates side by side, inspect verified evidence, and track recruitment decisions and interview stages.

## ✨ Key Features

### 👨‍💻 Candidate Features
- **4-Role Evaluation:** Select from `SDE`, `Frontend`, `Backend`, or `Full Stack` and get evaluated against role-specific database-driven rules.
- **Seven-Platform Integration & Verified Ownership:** Connect GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks, and CodeChef profiles; collection can be automatic, manual, or hybrid, with **GitHub OAuth auto-verification** (via Clerk), **GitHub profile/README cross-link verification**, and bio-token ownership challenges.
- **Asynchronous Data Collection:** Dedicated Redis + BullMQ background workers collect coding statistics, repository metadata, and technical project signals with per-candidate locks, collection cooldowns, authenticated rate-limit backoff, fork/toy-repo filtering, and CI/test/Docker engineering-depth signals.
- **Resilient Manual Fallback:** Schema-guarded external fetchers automatically trigger structured manual entry when an endpoint (such as LeetCode GraphQL) is unavailable or rate-limited.
- **Developer Score & Insufficient Data Protection:** Receive a deterministic role-specific score (plus run-over-run score diffs), with optional weight redistribution and an `Insufficient Data` status when core platform data is missing so unlinked accounts are not unfairly penalized.
- **Data Trust Score:** Separate metric showing the proportion of evidence obtained from external APIs and verified accounts versus self-reported manual entry.
- **Prompt-Injection-Safe, Cached AI Feedback:** Receive evidence-grounded strengths, skill gaps, repository insights, and actionable next steps—stripping raw READMEs before LLM prompts and caching responses by evidence hash with a deterministic fallback.
- **Granular Privacy, Visibility & Shareable Scorecards:** Independently manage data collection consent, recruiter discovery opt-in (with immediate hide/purge on revocation), recruiter outreach, contact info sharing, and **revocable shareable scorecard links**.

### 🏢 Recruiter Features
- **Job Postings & Pipeline Stages:** Create open role postings, associate candidates, and track interview stages (`shortlisted`, `screening`, `interview`, `offer`, `hired`, `rejected`).
- **Candidate Discovery, Blind-Review Mode & Filtering:** Explore opted-in candidates filtered by target role, developer score, data trust score, readiness, and verification status, with an optional **blind-review mode** that masks identifying details and surfaces explainable skill-overlap cards.
- **Assessment Reports & Evidence Audit:** Inspect detailed candidate score breakdowns, repository signals, and skill gaps.
- **Side-by-Side Candidate Comparison:** Compare multiple candidates applying for the same role with AI-assisted comparison summaries.
- **Recruitment Decisions & Outcome Calibration:** Record `accept`, `reject`, or `interview` decisions with recruiter notes, audit history, and immutable score snapshots for outcome analysis.
- **CSV Export:** Export filtered candidate shortlists and job pipeline entries for offline review.

### 🤖 AI-Powered Capabilities
- Generate personalized candidate feedback and improvement steps using sanitized, evidence-only inputs (raw README text is stripped before LLM prompts) and evidence-hash caching with deterministic fallback.
- Summarize repository architecture, testing, CI, and Docker maintainability signals inside strict prompt-injection delimiters.
- Summarize candidate comparisons for recruiters.

**Important:** AI never assigns or modifies Developer Scores. Numerical scores are calculated strictly by the deterministic scoring engine, and AI explains stored assessment evidence.

## 🔄 How DevRank Works

1. **Candidate Registration:** Candidates sign up via Clerk (with GitHub OAuth auto-verification and webhook user sync) and grant data collection consent.
2. **Select a Developer Role:** Candidates choose one of the 4 supported target roles (`SDE`, `Frontend`, `Backend`, or `Full Stack`).
3. **Connect Developer Profiles:** Candidates link GitHub, LeetCode, Codeforces, Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef profiles. Ownership is confirmed via Clerk GitHub OAuth, verified GitHub profile/README cross-links, or temporary bio-token challenges.
4. **Collect & Analyze Technical Evidence:** Background workers (with per-candidate locks, cooldowns, and rate-limit backoff) fetch external stats, filter forks and toy repos, score CI/test/Docker depth signals, and verify deployment URLs with DNS-level SSRF protection.
5. **Deterministic Role-Based Evaluation:** The database-driven scoring engine computes Developer Score, Data Trust Score, run-over-run score diffs, Readiness (`Ready`, `Trainable`, `Needs Growth`, or `Insufficient Data`), and Skill Gaps.
6. **Prompt-Safe, Cached AI Feedback & Shareable Scorecards:** OpenAI generates structured, evidence-grounded feedback from sanitized signals (raw READMEs stripped), cached by evidence hash with a deterministic fallback; candidates can publish or revoke shareable scorecard links.
7. **Recruiter Workflow:** Recruiters post roles, discover opted-in candidates (with optional blind-review mode and explainable skill-overlap cards), compare shortlists, advance interview stages, export CSVs, and log hiring outcomes.

## 🎯 Supported Developer Roles & Weights

All 4 roles are active and driven by versioned `ScoringRule` records in PostgreSQL:

| Developer Role | Key | Primary Evaluation Focus |
|---|---|---|
| Software Development Engineer | `sde` | Coding Profile (40%), Project Depth (25%), Testing & Docker (20%), GitHub Activity (15%) |
| Frontend Developer | `frontend` | Framework Repos (25%), Deployed UI (25%), Project Depth (20%), GitHub Activity (15%), Coding Profile (15%) |
| Backend Developer | `backend` | API Projects (25%), Project Depth (15%), Database Evidence (15%), Testing & Docker (15%), GitHub Activity (15%), Coding Profile (15%) |
| Full Stack Developer | `full_stack` | Framework Repos (20%), API Projects (20%), Deployed Projects (15%), Project Depth (15%), Database Evidence (10%), Testing & Docker (10%), Coding Profile (10%) |

### Readiness Levels & Missing Data Handling

| Condition / Score | Readiness |
|---|---|
| Missing core platform data required to evaluate | `Insufficient Data` |
| 75–100 (all required components present) | `Ready` |
| 50–74.9 (or >=75 with a missing required component) | `Trainable` |
| Below 50 (with sufficient baseline data) | `Needs Growth` |

- **Optional Weight Redistribution:** Missing *optional* components redistribute their weight proportionally across available components so missing secondary signals do not unfairly penalize candidates.
- **Required Components:** Missing *required* components score `0` (no redistribution) and cap Readiness at `Trainable`.

### Data Trust Score
Communicates the proportion of collected evidence obtained through external APIs/scanners (`fetched`) and bio-token checks (`verified`) versus manual self-reporting (`self_reported`).

## 🔐 Candidate Privacy & Recruiter Visibility

Data collection consent and recruiter visibility consent are strictly independent permissions enforced at the backend:
- Providing GitHub or coding profiles never automatically exposes a candidate to recruiters.
- Recruiter discovery requires explicit opt-in (`recruiter_discovery`).
- Recruiter outreach and contact info sharing require separate opt-in permissions.
- Candidates can withdraw visibility consent at any time, immediately hiding and purging their profile from recruiter discovery results.
- Recruiters can enable **blind-review mode** to evaluate candidates without names, handles, or contact details, while candidates can generate and revoke **shareable scorecard links** on demand.

## 🏗️ System Architecture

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

- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, `@clerk/nextjs`
- **Backend:** Node.js, Express.js, TypeScript, `@clerk/express`, Zod
- **Worker & Cache:** Redis, BullMQ (`@devrank/worker`)
- **Database & ORM:** PostgreSQL, Prisma ORM (`apps/api/prisma`)
- **External Integrations:** GitHub REST API (authenticated), Codeforces API, LeetCode GraphQL (schema-guarded + fallback), plus account records for Codewars, AtCoder, GeeksforGeeks (`gfg`), and CodeChef.
- **AI:** OpenAI API (Structured JSON + deterministic fallback)
- **Testing & Quality:** Vitest, Supertest, ESLint, Prettier

## ⚠️ Known Considerations

- LeetCode uses an unofficial GraphQL endpoint; schema validation and automatic manual fallback ensure candidate assessments never stall if LeetCode changes its API.
- Bio-token verification confirms account control where supported; it does not establish authorship of every individual repository.
- Default role weights are initial calibrated baselines and should be periodically reviewed against recruiter hiring outcomes stored in `ScoreSnapshot` and `RecruiterDecision`.# devrank
# devrank
