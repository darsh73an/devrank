# Production improvement release audit

See the [R7 release report](R7-RELEASE.md) for the current audit decisions, measured benchmark results and outstanding staging checks. The runs below are historical.

## Day 7 verification boundary

The full local suite passed 718 tests with disposable PostgreSQL and Redis. Fixture coverage spans developer-first onboarding, profile editing and publication, platform ownership, BullMQ evaluation progress and retries, assessment comparison, downloads, notifications, settings and support. Recruiter and admin fixtures cover applications, verified-email invitations, owned jobs, discovery, comparisons, pipeline, moderation and operational access. A locally signed Clerk-shaped fixture verifies rejection of pending and expired bearer sessions. Provider settings and real identities were outside this run.

### Browser workflows

Chromium passed 26 page checks at 320 px before the system restarted and 90 more at 375, 768 and 1440 px after resuming, in light and dark themes. The resumed matrix covered the candidate dashboard and profile, contact form, recruiter jobs, discovery and pipeline, admin workspace, applications and support, settings, and the inbox. Tests exercised viewport fit, keyboard navigation, popover dismissal and focus return. The candidate journey also saved a biography, verified the anonymous rendering of a newly published link, revoked the link, downloaded the assessment PDF, and checked that a guest cannot export data. The browser used Clerk fixtures and real local Express endpoints, PostgreSQL and Redis.

### Security and resilience

- Professional profile publication, recruiter discovery and scorecard sharing keep distinct gates. Revocation ends subsequent public access. Profile URLs use no-store and no-referrer, and profiles display allowlisted text and validated links. Staging should verify that CDN rules and application logs preserve these boundaries.
- Owner-only assessment PDFs and personal-data exports enforce account scope. Report tests cover correct scores and versions, date, private-field exclusions, Unicode fallback and multipage layout. A bracketed code point identifies a glyph the built-in fonts cannot show. Full multilingual font coverage is unavailable.
- A failed notification outbox write can commit through durable recovery on the same database. A failed worker transfer retains saved events, and recipient and event IDs suppress duplicates. During a runtime smoke check, a fresh worker picked up the same recovery row after the injected PostgreSQL failure was cleared and delivered one notification. If PostgreSQL cannot persist either the outbox or recovery record, the business transaction rolls back. Events lost before recovery shipped cannot be inferred safely.
- The guest support limiter accepts a forwarded IP only through two configured trust boundaries. Deployments without that setup share the proxy peer bucket and need per-client edge limits. Confirm the ingress strips caller-supplied headers and rejects direct access to privileged proxy paths. [Proxy setup](ARCHITECTURE.md#support-tickets)
- Express liveness and database readiness have separate endpoints. Monitor Redis, BullMQ and notification backlogs independently. Application shutdown closes its PostgreSQL and Redis connections. Deployed failover, CDN behavior and provider authentication are open checks. The Prisma upgrade advisory and Next.js ESLint detection warning do not affect the separate lint run.

### Performance and outstanding measurements

The selected assessment PDF path skips candidate comparison history and repository advisory reconstruction. It uses stored evidence without new platform or OpenAI requests. The dashboard composes six protected reads covering report, progress, platforms, consent, scorecard sharing and activity. Each API request still performs Clerk identity resolution. Local fixtures do not establish provider rate limits, export behavior for unusually large accounts, or production performance. Next.js reported 103 kB of shared first-load JavaScript, 244 kB for the candidate dashboard and 295 kB for settings in the isolated build.

The local loopback measurements below use a warmed fixture with 30 sequential requests per endpoint, after five warm-ups. Timings include the response body and exclude Clerk network calls.

| Express route                                | Median | 95th percentile |
| -------------------------------------------- | -----: | --------------: |
| `GET /api/v1/candidate/dashboard`            | 6.2 ms |          9.4 ms |
| `GET /api/v1/candidate/professional-profile` | 4.2 ms |          5.5 ms |
| `GET /api/v1/report/assessment.pdf`          | 8.6 ms |         10.5 ms |

Before release, complete the [deployment checklist](../README.md#production-deployment-checklist), including turning off Clerk self-service deletion. Use controlled accounts for password management, MFA where configured, active session management, logout and stale-session handling. The Day 30 verification below records earlier work and should be read as historical evidence.

## Day 30 release audit

**Disposition:** Local release checks passed. Days 26–30 remain open for provider-backed staging verification. There was no production deployment or production load test.

## Verification boundaries

| Journey     | Verified locally                                                                                                                                                                                                                                                                                                                                                                                                                                 | Live verification pending                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Candidate   | API and UI integration tests cover role selection, onboarding, profile and project URLs, platform linking and ownership outcomes, PDF upload/replacement/deletion, independent consent, admission, worker execution, evidence and report history, and scorecard publication and revocation. Firefox checked protected-route redirects, the wizard and dashboard component fixtures, and a public link backed by a real local API and PostgreSQL. | Sign in with a real candidate. Link and verify representative accounts controlled by that candidate, then complete the journey from onboarding through a worker run and browser publication and revocation. |
| Recruiter   | API tests exercise recruiter invitation and role restrictions, job isolation, discovery, comparison, blind review, shortlist, stage transitions, private feedback, hiring, CV and CSV downloads, and subsequent-access revocation. Firefox checked redirects and the job, discovery, comparison, pipeline, and calibration fixtures.                                                                                                             | Accept a real invitation and complete the browser workflow through downloads, decisions, and candidate withdrawal using separate consented test candidates.                                                 |
| Advisory AI | Controlled Responses API payloads cover valid structured feedback and repository findings, grounding, invalid selections, retries/fallback, and consent withdrawal. The worker persists the deterministic snapshot before generating advisory reports. Tests verify preservation of score and readiness.                                                                                                                                         | Verify the provider against a configured OpenAI project and an eligible consented candidate with scanned repository evidence.                                                                               |

### Live setup requirements

- Configure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in the web environment and the matching `CLERK_SECRET_KEY` on the API. Set `CLERK_AUTHORIZED_PARTIES` to trusted web origins and `API_URL` to the correct API origin. Configure the Clerk user lifecycle webhook at `/api/v1/webhooks/clerk` with `CLERK_WEBHOOK_SECRET`. A PEM in `CLERK_JWT_KEY` is optional. Use distinct real candidate and recruiter accounts and an admin bound to an explicitly verified Clerk subject. Create an unexpired invitation for the recruiter's verified primary email.
- Enable GitHub OAuth in the same Clerk instance for OAuth ownership checks. Use consented, controlled coding accounts where bio-token and cross-link checks can be changed. `GITHUB_TOKEN` is optional for public GitHub fetches and raises the authenticated rate limit. Codeforces public data collection needs a controlled account for workflow verification. LeetCode automatic collection requires provider permission and a supplied `authorizedLeetCode` transport in the worker. The default worker supports manual fallback.
- Provide `OPENAI_API_KEY` with access to a Responses API model supporting strict Structured Outputs, and set `OPENAI_MODEL` to the enabled model. Keep `CODE_ANALYSIS_MAX_REPOSITORIES` positive and submit an evaluation with collection consent and an accepted public repository with analyzable source. Check for an OpenAI model version in both advisory results and verify the authoritative snapshot remains unchanged. A deterministic response indicates fallback.
- The environment had blank Clerk, GitHub, and OpenAI credentials and lacked authenticated test accounts. Local browser fixtures and controlled HTTP providers supply the evidence in this report.

## Security audit

| Area                                         | Result                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Account binding and privilege escalation     | Removed email-based reassignment of an existing Clerk identity. An email collision returns a conflict. Only a verified primary email can be synchronized for recruiter invitations. The signed webhook uses the same verified-email rule. Role selection checks the persisted account under a PostgreSQL row lock so competing selections cannot create both profiles or consume an unused invitation. |
| Authorization, IDOR, recruiter job isolation | Reviewed candidate routes, owned job queries and locks, admin gates, and public token boundaries. Integration coverage includes foreign candidate IDs and recruiter-owned job restrictions.                                                                                                                                                                                                            |
| SQL injection, XSS, CSRF, CORS               | Reviewed Prisma bound parameters and fixed SQL fragments, typed inputs and React rendering, Next.js server action origin checks, and bearer-authenticated Express routes. Express emits no cross-origin access header. Added API-wide private no-store, no-sniff and referrer protection, and removed parser errors that could reflect input.                                                          |
| SSRF, DNS rebinding, unsafe redirects        | The deployment verifier rejects unsafe schemes and nonpublic targets, validates all resolved addresses, pins the approved address, and repeats validation on redirects. The provider clients use allowlisted endpoints and disable redirects. Controlled tests cover private and metadata IPs, redirects, timeouts, and unavailable evidence.                                                          |
| Input validation and rate limits             | Zod and bounded parsers validate request inputs. Candidate cooldown, queue pacing, and Retry-After coordination cover evaluation and upstream requests. General edge rate limits for auth, upload, and public routes require deployment configuration.                                                                                                                                                 |
| Resume uploads                               | Private PostgreSQL storage, bounded PDF checks, fixed attachment names, and ownership or current consent checks. PDF validation covers structure and known active content. Antivirus, at-rest encryption, and backup retention are deployment controls.                                                                                                                                                |
| Secrets and logging                          | Removed Prisma API query error logging and normalized malformed JSON and Clerk auth errors. Worker failure metadata and logs emit controlled codes. Docker Compose now publishes local database and Redis ports on loopback for new or recreated containers. Existing containers were left running.                                                                                                    |
| CSV and blind review                         | Tested CSV quoting and formula neutralization and blinded identity/contact suppression. Blind mode scopes aliases to recruiter and job, suppresses private text, and denies resume access in a blind job. Technical evidence and prior authorized access can still let an observer correlate identities.                                                                                               |
| Consent and AI safety                        | Current consent is checked on discovery, exports, resume and scorecard access, and throughout worker/provider processing. AI receives structured facts and validates result references against the saved evidence. AI has no authoritative score or readiness write path. Revocation does not retrieve earlier downloads or recall a completed upstream request.                                       |
| Dependencies                                 | npm initially reported 8 affected package entries (2 critical, 4 high, 2 moderate). Upgraded the web test runner to Vitest 5.1.2 and pinned patched PostCSS 8.5.34 and Prisma's compatible Effect 3.22.5. The full follow-up npm registry audit reported 0 known vulnerabilities for this lockfile at audit time.                                                                                      |

## Reliability and failure handling

- PostgreSQL integration tests cover role and queue admission locks, evidence and checkpoint consistency, concurrent updates, duplicate admin retry, and candidate-scoped access.
- Redis and BullMQ tests exercise pending job reconciliation after unavailable Redis, candidate lease renewal and expiry, retry delays, exhausted failures, DLQ recovery, worker restart and stalled-job limits, and graceful worker drain.
- Cache tests cover TTL expiry, invalid payloads, candidate scope, account relinks, repository privacy and commit changes, cache outages, and force-refresh generations. Simulated provider limits exercise shared retry windows with PostgreSQL and Redis running locally.
- Scoring tests cover observed zero, unavailable and missing evidence, partial upstream results, and Insufficient Data. The API has separate HTTP liveness and database readiness. Production queue backlog, queue latency, and outage recovery across infrastructure failover are unmeasured.

## Benchmarks

These Day 30 counts are historical. The [R5 rerun](R5-OPERATIONS.md#controlled-queue-checks) checks the current conflict-to-penalty transition and verifies worker output after reconciliation.

Complete the local setup first to install dependencies, generate Prisma, and build the shared contracts. Use an isolated, migrated local database and Redis logical database or instance. The harness creates uniquely named candidates and queue namespaces and removes its fixtures afterward. It upserts the four scoring policies and leaves those policies installed. Keep GitHub credentials unset during these runs. Both modes use the real candidate route, PostgreSQL admission, Redis, BullMQ, and the worker. The bearer identity resolver uses fixture identities and the app synchronizes those subjects through PostgreSQL. Upstream stand-ins return HTTP on loopback and receive no real credentials.

Follow the [isolated service checks and commands](R5-OPERATIONS.md#controlled-queue-checks) before running either workload.

**Environment.** 29 November 2026, Linux x86-64 with 12 logical CPUs visible, Node.js 22.22.1, PostgreSQL 16.16, Redis 7.4.12, BullMQ 6.7.10. The database was a dedicated local audit database created on the existing local PostgreSQL container. Redis used logical database 13. Measurements use baseline revision `6974a7a` plus the Day 30 working-tree changes.

### A. Cold and warm evidence cache

Both passes evaluated the same five backend candidates in the same sequence. Each had one public GitHub repository with one source blob, a Codeforces profile and a fixture authorized LeetCode account. Each generated three platform observations, one repository record, and one score. The harness enforces matching scores and evidence availability across passes. It counts HTTP requests at the provider fixture server and emits raw request paths and per-provider counts. A unique queue namespace starts cold. The same namespace and account revisions warm the second pass. The benchmark sets collection cooldown to 0 to repeat the workload immediately with force refresh disabled. Rate-limit pacing and GitHub revalidation remain active. Cache TTLs were 30 minutes for GitHub, 60 minutes each for Codeforces and LeetCode, and 24 hours for repository scans.

| Provider   | Cold requests | Warm requests |
| ---------- | ------------: | ------------: |
| GitHub     |            35 |            10 |
| Codeforces |            15 |             0 |
| LeetCode   |             5 |             0 |
| **Total**  |        **55** |        **10** |

**81.82% reduction**, calculated as `((55 − 10) / 55) × 100`. This exceeds the 80% target for this workload. GitHub alone reduced calls by 71.43%. Its warm pass still checked the repository list and branch head. Provider mix, repository changes, expiry, and the default LeetCode fallback change the production request profile.

### B. Concurrent evaluation admission

The harness issued 100 HTTP requests for one eligible, consented candidate with no active run or cooldown. A barrier released all 100 after arrival at Express before authentication and admission. The worker was paused during the burst so the harness could inspect the real queue before consuming it. It then started the worker, verified the resulting evidence and score, and observed queue events through one reconciliation interval.

| Metric                          | Measured |
| ------------------------------- | -------: |
| Requests arrived before release |      100 |
| HTTP 202 / HTTP 409             |   1 / 99 |
| Persisted runs / BullMQ job IDs |    1 / 1 |
| Worker starts / completions     |    1 / 1 |
| Duplicate jobs / executions     |    0 / 0 |

This meets the single-admission target on the controlled local burst. It does not measure fleet throughput or behavior under multi-tenant saturation.

## Browser and deployment

Firefox verification used built Next.js routes for the landing page, unconfigured sign-in/sign-up states, private route redirects, and a public scorecard with a seeded assessment and live local revocation. Candidate and recruiter interactive views used isolated UI fixtures. Public routes and representative candidate and recruiter views passed responsive checks at 390, 820, and 1280 px in light and dark themes. Keyboard exercises covered the skip link, forms, filters, and evidence dialog focus restoration. The browser and component suites exercised loading, empty, and error states. The audit improved secondary button contrast in dark mode and applied the selected color scheme to native browser controls. Configured Clerk screens and authenticated end-to-end browser navigation require staging credentials.

Representative screenshots are grouped by source.

- Built web routes. [Desktop landing](screenshots/landing-light-1280.png) · [Mobile landing](screenshots/landing-dark-390.png)
- Built web and API with seeded local PostgreSQL. [Public scorecard](screenshots/public-scorecard-local.png)
- Candidate component fixtures. [Onboarding](screenshots/candidate-onboarding-fixture.png) · [Dashboard](screenshots/candidate-dashboard-fixture.png)
- Recruiter component fixtures. [Discovery](screenshots/recruiter-discovery-fixture.png) · [Pipeline](screenshots/recruiter-pipeline-fixture.png)

The five mandatory commands passed with 502 tests (16 contracts, 37 web, 174 API, 275 worker). A clean `npm ci` succeeded in a temporary copy without credentials or generated assets. All nine migrations applied to a fresh local database, and the rules-only seed command succeeded. A built API smoke test returned 200 from `/health` with and without database connectivity and returned 503 from `/ready` when PostgreSQL was unavailable. The built API and worker both exited cleanly on SIGTERM. The build produces separate Next.js, API, and worker entry points. Use TLS, private service networking, Redis queue durability and a suitable eviction policy, authenticated database access, protected backups, health monitoring, and public endpoint throttling before release. Verify the configured Clerk and OpenAI workflows and run staging recovery and capacity checks before promoting to production. [Setup and launch commands](../README.md#local-setup)
