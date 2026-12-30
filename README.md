# DevRank

DevRank helps developers and recruiters assess engineering evidence that is scattered across coding platforms, repositories, and deployment URLs. It collects signals asynchronously, records their provenance, and applies versioned rules for four developer roles. Candidates can inspect how each result was formed and choose what to share.

## Workflows

- **Public entry points** start at Home. **Start your evaluation** takes new developers to sign-up. **Become a recruiter** opens the application after sign-in. Methodology explains role weights, readiness, evidence sources and limits. Contact links to private requests and ticket tracking.

- **Candidates** sign in through Clerk, choose a target engineering role, create a profile, and link coding accounts. The wizard supports ownership checks where available, manual stats, an optional PDF resume, optional project URLs, and independent consent controls. Evaluations have progress, history, role-specific scorecards, evidence citations, advisory feedback, and revocable public links. The candidate profile editor supports professional details, skills, education, employment, internships and featured projects. Candidates can preview and publish a professional profile independently of their evaluation and recruiter discovery settings. [Professional profile](docs/ARCHITECTURE.md#professional-profile-web-routes)
- **Candidate dashboard** at `/candidate/dashboard` brings together profile completeness, worker checkpoints, prioritized next steps, score progression by role, connected platforms, and recent account activity. Candidates can inspect the latest compatible score comparison and download a private DevRank assessment PDF. [Dashboard data and download permissions](docs/ARCHITECTURE.md#candidate-dashboard)
- **Recruiters** apply at `/become-a-recruiter` using a verified account email. Admins review applications in **Workspace → Recruiter Applications** and share approved invitations privately. Accepting a matching invitation activates the recruiter workspace. They can manage jobs, discover opted-in candidates, compare compatible assessments, run blind review, shortlist candidates, record interview stages and private feedback, and make hiring decisions. Owned job contexts govern pipeline access, resume downloads, and CSV exports. Calibration reports aggregate score-to-outcome correlations only for eligible cohorts.
- **Account settings** are available from the account menu for candidates, recruiters and admins. Open `/settings` to manage account information with Clerk, edit eligible privacy and developer platform settings, manage in-app notification preferences, choose a theme, download personal data or request deletion through support. On narrow screens, open the section selector under Account settings to switch sections. [Account settings and API](docs/ARCHITECTURE.md#account-settings)
- **Notifications** appear in the authenticated header and at `/notifications`. The inbox supports category filters, unread counts, mark-as-read actions and deletion. Optional updates use the existing opt-in preferences. The existing worker delivers committed events from PostgreSQL, and inbox items expire after 90 days. [Notification events, endpoints, and delivery](docs/ARCHITECTURE.md#notification-centre)

## Appearance

Midnight Bento (dark) and Misty Violet (light) share the same page layouts and controls. Use the header toggle to switch palettes, or select **System** under **Settings → Appearance** to follow your device. DevRank saves the choice in this browser and applies it before first paint.

Shared color, surface and control tokens live in `apps/web/app/globals.css`. The home page’s interactive scoring breakdown uses the same role metadata as Methodology.

## Stack and architecture

[System architecture diagram (SVG)](docs/DevRank-Architecture.svg) · [High-resolution PNG](docs/DevRank-Architecture.png)

| Layer | Technology |
| --- | --- |
| Web | Next.js App Router, React, TypeScript, Tailwind CSS, Clerk |
| API | Express, Clerk, Zod contracts shared with the web and worker |
| Persistence | PostgreSQL 16, Prisma |
| Queue and cache | Redis 7, BullMQ, separate worker process |
| Evidence | GitHub REST, GitLab REST and GraphQL, Codeforces API, LeetCode GraphQL with an authorized transport, structured manual stats, and bounded deployment probes |
| Advisory reports | OpenAI Responses API Structured Outputs and deterministic fallback |

```text
Browser → Next.js → Express → PostgreSQL (users, consents, runs, snapshots)
                           └→ Redis / BullMQ → Worker → Platform APIs
                                             ├→ Repository and deployment checks
                                             ├→ Deterministic scoring → PostgreSQL
                                             └→ Advisory feedback and code analysis
```

The API reserves a run and writes its queue intent in one PostgreSQL transaction. The worker resumes saved checkpoints after interruption, checks current collection consent, fetches evidence under shared upstream rate limits, and saves the score before generating advisory reports. A candidate lock, stable job ID, and token-owned worker lease protect different stages of the lifecycle. [Architecture and API behavior](docs/ARCHITECTURE.md)

## Nine supported platforms

GitHub, GitLab, Codeforces, LeetCode, Codewars, AtCoder, GeeksforGeeks, CodeChef and HackerRank support linking. See the [capability matrix](docs/R2-PLATFORM-OWNERSHIP.md) for the difference between ownership proof and metrics.

- **GitLab.com** supports automatic public personal project analysis. In production, enable [GitLab in Clerk](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/gitlab), register the redirect URI supplied by Clerk with GitLab, request `read_user`, and enter the GitLab Application ID and Secret in Clerk. Keep Clerk's signed `user.updated` delivery enabled and configure `CLERK_WEBHOOK_SECRET`. Connect GitLab under Sign-in & devices, then link the matching username or use Check GitLab OAuth. Allow worker HTTPS requests to GitLab.com under `/api/v4/` and `/api/graphql` for public data and fork checks. The worker needs no GitLab token. Follow the [controlled GitLab release checks](docs/GITLAB-RELEASE.md) before enabling recruiter use.
- **HackerRank** supports a username or `https://www.hackerrank.com/profile/<handle>`. Enter problems solved and optional statistics, SQL badge, language skills and certifications. These claims stay private. There is no automatic community collector, ownership proof or credential to configure.
- **Upgrade** with `./node_modules/.bin/prisma migrate deploy --config apps/api/prisma.config.ts` and `./node_modules/.bin/prisma generate --config apps/api/prisma.config.ts`. Deploy matching contracts, API, worker and web builds together. Migration `20261223000000_gitlab_hackerrank` extends the platform enum. Apply `20261223010000_gitlab_connection` for the Clerk connection ID. Recheck any existing GitLab proofs and evaluate again before release. No reseeding or assessment rewrite is needed.

Repository signals apply across roles. Exact Git trees count once. GitLab project history cannot supply candidate-authored GitHub activity. Roles that weight this component return Insufficient Data when GitLab is the only repository source. See [scoring](docs/SCORING.md).

## Scoring

| Target role | Seeded weights |
| --- | --- |
| SDE | Coding 40%, project depth 25%, testing/CI/Docker 20%, GitHub activity 15% |
| Frontend | Framework repositories 25%, deployed projects 25%, project depth 20%, GitHub activity 15%, coding 15% |
| Backend | API projects 25%, project depth 15%, database evidence 15%, testing/CI/Docker 15%, GitHub activity 15%, coding 15% |
| Full Stack | Framework repositories 20%, API projects 20%, deployed projects 15%, project depth 15%, database evidence 10%, testing/CI/Docker 10%, coding 10% |

The worker applies the active PostgreSQL role rule to a run-scoped evidence snapshot. The default readiness thresholds are 75 for Ready and 50 for Trainable. Readiness is experimental. Private V2 explorations retain self-reports, probes and optional redistribution. Supported V3 assessments use verified fetched evidence with fixed in-scope shares. Missing required or unavailable weighted components produce Insufficient Data. Measured zero, missing evidence, unavailable evidence, and lower-bound evidence remain distinct. The Data Trust Score describes evidence provenance separately from the Developer Score. Reports compare compatible snapshots. [Formulas and evidence rules](docs/SCORING.md)

OpenAI receives bounded, allowlisted facts and selects grounded advisory findings. The worker validates those selections and renders citations locally. Authoritative scores and readiness come from the deterministic engine.

## Security and privacy

- Clerk subjects bind accounts. Recruiter invitation acceptance requires a verified primary email. PostgreSQL serializes invitation acceptance and preserves candidate history during the transition.
- Role guards, recruiter-owned job contexts, candidate ownership, and current consent checks protect API access. Collection, recruiter discovery, outreach, contact sharing, resumes, and scorecard sharing each have separate grants.
- Blind review uses recruiter/job-scoped aliases and suppresses identifying fields. Public scorecards use expiring, revocable links with token hashes stored in PostgreSQL.
- PDF resumes remain in private PostgreSQL storage and download as attachments. Uploads have type, size, and structural limits with active-content filtering. CSV fields are quoted and formula-like cells are neutralized.
- Deployment probes check public DNS and IP ranges, pin the validated address, and revalidate redirects. OpenAI prompts use structured facts and omit raw repository content, resumes, and credentials.

[Security findings, verification, and limitations](docs/RELEASE-AUDIT.md)

## Local setup

Use Node.js 22.12 or newer in the 22 LTS series, npm, and Docker with Compose. Run from the repository root.

```bash
cp .env.example .env
cp apps/web/.env.local.example apps/web/.env.local
npm ci
npm run build --workspace=@devrank/contracts
docker compose up -d --wait
npx prisma migrate deploy --config apps/api/prisma.config.ts
npm exec --workspace=@devrank/api -- prisma db seed -- --rules-only
```

Start `npm run dev:api`, `npm run dev:worker`, and `npm run dev` in separate terminals. The web app runs on port 3000 by default. The API runs on port 4000 with `GET /health` for liveness and `GET /ready` for dependency readiness, including current migrations, active rules, Redis and a worker heartbeat. Local Compose binds PostgreSQL and Redis to loopback on ports 55432 and 56379. The seed command without `--rules-only` adds demo records for a disposable development database.

| Configuration | Purpose |
| --- | --- |
| `DATABASE_URL`, `REDIS_URL` | Root environment for the API and worker. Use the same queue Redis on both processes. |
| `API_URL` | Web server origin for Express. Keep the API private behind the web service where possible. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Web env. Use the same Clerk instance on both services. The API needs `CLERK_SECRET_KEY` and a configured `CLERK_AUTHORIZED_PARTIES` origin list. |
| `CLERK_JWT_KEY`, `CLERK_WEBHOOK_SECRET` | Optional JWT verification PEM and the signing secret for the Clerk user lifecycle webhook. The API requires the webhook secret in production. |
| `TRUST_EDGE_CLIENT_IP`, `TRUSTED_PROXY_ADDRESSES` | Optional web and API configuration for guest support, public profiles and scorecards. See [proxy trust requirements](docs/R5-OPERATIONS.md#public-client-address). |
| `LIMIT_*_PER_MINUTE` | Optional API [operation budgets and outage behavior](docs/R5-OPERATIONS.md#request-budgets). |
| `GITHUB_TOKEN` | Optional server credential for GitHub rate limits. Enable GitHub OAuth in Clerk for OAuth ownership verification. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional OpenAI project credential and a model with Responses API Structured Outputs. A blank key uses deterministic reports. |
| `COLLECTION_*`, `CODE_ANALYSIS_*`, `RESUME_MAX_BYTES`, `SCORECARD_DEFAULT_TTL_SECONDS` | Queue retries and concurrency, cache TTLs, advisory limits, PDF upload size, and sharing lifetime. |

[Root and web environment examples](.env.example) · [Web environment](apps/web/.env.local.example)

## Tests and benchmarks

See [R5 measurements and isolated benchmark setup](docs/R5-OPERATIONS.md#controlled-queue-checks). Current collection policy gives one admission, four conflicts and 95 penalties under the default 100-request fixture.

Use a disposable migrated database and Redis instance for `npm test`. Tests exercise PostgreSQL constraints and real BullMQ queues, with controlled authentication and provider fixtures where credentials are needed.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run benchmark -- cache
npm run benchmark -- concurrency
```

Day 30 local measurements found **81.82% fewer outbound requests (55 cold, 10 warm)** and **one admission, one persisted run, one queued job, and zero duplicate executions across 100 simultaneous submissions**. The cache profile includes five candidates with GitHub, Codeforces, and a fixture authorized LeetCode transport. Requests are counted by a loopback provider server. Benchmark B sends HTTP requests through the real Express admission route before starting the real worker. [Reproduction, raw counts, and environment](docs/RELEASE-AUDIT.md#benchmarks)

## Deployment and known limitations

### Production deployment checklist

Follow the [R6 release and recovery checklist](docs/R6-RELEASE.md) for service-specific configuration checks, first administrator provisioning, restore drills, rollback limits and staging evidence. Production web builds require Clerk settings and the server-side API origin. Use the development server for unconfigured local fixtures.

1. Provision matching production Clerk keys and HTTPS origins. Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` at web build time. Set `CLERK_SECRET_KEY` and `CLERK_AUTHORIZED_PARTIES` on web and API. Configure Clerk sign-in and sign-up paths, post-sign-out URL, OAuth credentials where used, and the signed user lifecycle webhook at `/api/v1/webhooks/clerk`. Supply `CLERK_WEBHOOK_SECRET` to the API. Use Clerk JWKS lookup through the secret key if the configured SDK cannot validate the instance's PEM key size. [Clerk production setup](https://clerk.com/docs/guides/development/deployment/production)
2. Switch Clerk Dashboard to the intended instance. Open **User & authentication → User model → User permissions**, turn off **Allow users to delete their accounts**, and save. Repeat for each staging or production instance serving DevRank. Verify in an isolated Clerk test account that both the DevRank profile component and Clerk Account Portal respect the support-only deletion flow. [Clerk user model](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options#user-model)
3. Set `DATABASE_URL`, `REDIS_URL`, and web `API_URL` explicitly. Keep PostgreSQL and Redis private, use TLS and scoped credentials, and protect backups. Keep secrets in the service secret manager. Run `npx prisma migrate deploy --config apps/api/prisma.config.ts`, confirm migration status and drift, then on a fresh installation seed scoring rules with `npm exec --workspace=@devrank/api -- prisma db seed -- --rules-only`. Apply all pending migrations, including `20261219000000_guest_response`, before starting the new worker or API.
4. Start the worker and API with `node apps/worker/dist/index.js` and `node apps/api/dist/index.js`. Check `/health` for API liveness and `/ready` for dependency readiness. Run `node apps/api/dist/ops/readiness.js` privately. Start web with `npm exec --workspace=@devrank/web -- next start`. Monitor Redis, BullMQ backlog and failures, and delivery and recovery age separately. Allow services to drain on shutdown.
5. Allowlist hosts and redirect origins at HTTPS ingress. Keep API CORS closed for the same-origin web architecture. Verify private no-store headers, Clerk-compatible browser security headers, and edge rate limits for auth, public links and uploads. Enable guest client forwarding only through the configured trust chain. Redact Clerk tokens, shared link IDs and personal data from infrastructure logs. [Guest support proxy setup](docs/ARCHITECTURE.md#support-tickets)
6. Complete candidate, recruiter and admin smoke tests with isolated provider-backed accounts, including password and MFA flows where enabled, session revocation and expiry, logout, invitation acceptance and the account deletion request. Exercise a controlled queue interruption, Postgres reconnect, and guest throttling through the deployed ingress before release. [Release checks and limitations](docs/RELEASE-AUDIT.md)

- The default worker uses manual fallback for LeetCode unless integrated with a permitted GraphQL transport. Bio ownership checks vary by platform. Account control and repository structure provide limited evidence about authorship and code behavior.
- Blind review can reduce identity exposure within the review context. Technical evidence can still be correlated with outside information. Revocation applies to subsequent access, and recipients may retain earlier downloads.
- PDF structural inspection has limited scope. Production malware scanning, infrastructure hardening, and provider-backed staging validation remain release prerequisites. [Release readiness and open checks](docs/RELEASE-AUDIT.md)

### Support requests

Use `/contact` for private support. Signed-in users can track conversations at
`/contact/tickets`. Filter by category, status or search by subject or reference.
Open a ticket to see its conversation and reply while it is open or in progress.
Administrators manage the queue at `/workspace/support`. Guest submissions
receive a reference on screen and have no online tracking or automated email.
Staff can save internal notes and guest reply drafts, then record a failed or
staff-confirmed send through an approved external mailbox. See the
[manual response procedure](docs/R6-RELEASE.md#guest-responses-and-invitations).
