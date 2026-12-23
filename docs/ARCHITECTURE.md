# DevRank Architecture

DevRank is a TypeScript monorepo for developer assessment and recruitment. The root npm workspace contains four packages:

- `apps/web`: Next.js App Router UI for candidates and recruiters.
- `apps/api`: Express REST API. It owns authentication, consent enforcement, profile and recruiter workflows, and access to persistent application data.
- `apps/worker`: asynchronous collection, repository analysis, scoring, and report generation workers. Redis and BullMQ provide queueing and evidence caching.
- `packages/contracts`: shared TypeScript contracts and Zod schemas.

## GitLab and HackerRank

The shared registry declares nine linkable platforms. GitLab ownership uses [Clerk GitLab OAuth](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/gitlab) independently of collection. DevRank stores the numeric GitLab user ID, the Clerk external account ID for new proofs and a separate random proof ID. The dashboard matches current GitLab counts to that proof and keeps unverified observations separate. The worker sends no OAuth credentials. For a bound GitLab account, the worker checks the public user ID against the stored provider ID before listing projects or caching analysis. The numeric user's personal project listing and project details must agree on the project ID and exact path. When anonymous responses omit the owner, both must identify the same user namespace by ID and full path. Namespace IDs and user IDs are independent. Any contradictory owner ID disqualifies the project. GitHub and GitLab IDs have separate namespaces.

The repository phase uses the existing candidate lease, per-request consent checks, Redis provider cooldown, retry checkpoints and candidate-scoped analysis cache. GitLab requests use the fixed GitLab.com REST v4 and GraphQL endpoints, reject redirects, time out after 10 seconds and cap JSON at 8 MiB. The worker resolves the exact [username](https://docs.gitlab.com/api/users/), pages through up to 300 [project listings](https://docs.gitlab.com/api/projects/) and checks details for up to ten recent personal projects. Anonymous REST details can omit fork information. Before scanning, the worker checks the [GraphQL Project](https://docs.gitlab.com/api/graphql/reference/#project) ID, full path and explicit `isForked` flag. Missing or inconsistent fork metadata stops collection. Only public personal projects with a default branch and a negative fork check proceed. Projects without a default branch are skipped even if GitLab omits the fork count. Scannable repositories still require that count. Group projects, private repositories and self-managed hosts are outside scope.

[Commit history](https://docs.gitlab.com/api/commits/) and the [recursive tree](https://docs.gitlab.com/api/repositories/) use the observed default branch head. History stops at 300 commits with a lower-bound flag. Trees that reach the 2,000-entry limit without confirming completion cannot score. The worker reconstructs the Git root tree ID from immediate child entries and uses the same tree key as GitHub. The shared scanner validates blob bytes, applies the 64 KiB content limit and detects implementation, test, CI configuration, Docker and documentation signals. Configuration alone cannot show that a pipeline passed. Project language percentages and last activity are observations at collection time. The existing optional AI code review remains GitHub-only.

Project visibility and head are read on every run. Only validated complete analysis can be reused under the repository TTL. Keys include the provider, account revision, project ID, path, branch, commit and tree. A relink changes the revision. Forced refresh or a new collection consent grant changes the cache generation. Old Redis entries become unreachable and expire under their original TTL. GitLab retries can contribute only scans matching the selected project revision. Missing attribution prevents external use. A failed metadata request can leave the entire GitLab observation unavailable.

[HackerRank's API overview](https://support.hackerrank.com/articles/2067417637-api-overview) documents enterprise hiring workflows. We found no documented community profile API or dependable ownership flow for this use. DevRank issues no HackerRank requests. A public link or a claimed [certification](https://help.hackerrank.com/articles/2563639100) supplies no proof. The manual form stores bounded claims with the account and private manual snapshot. Supported assessments exclude manual observations.

## Data and processing

PostgreSQL 16 is the system of record, accessed through Prisma from the API and worker. Redis 7 supports background jobs and cache entries. The API accepts requests from the web app and coordinates durable workflows with the worker. External platform data is collected with provenance, deterministic role-based scoring produces all numerical results, and OpenAI is limited to evidence-grounded explanations and summaries.

```text
Browser → Next.js Web → Express API → PostgreSQL
                                  └→ Redis / BullMQ → Worker → External platform APIs / OpenAI
```

The four supported role targets are SDE, Frontend, Backend, and Full Stack. Candidate data collection consent, recruiter discovery, recruiter outreach, and contact sharing remain separate permissions enforced by the API. AI output does not assign or change scores.

## Local development

Copy `.env.example` to `.env`, then run `docker compose up -d` to start PostgreSQL and Redis. Use the root npm scripts to run workspace type checks, linting, formatting checks, and builds. The API exposes `GET /health` for process liveness and `GET /ready` for dependency readiness. The latter checks PostgreSQL, migration checksums, active policies, Redis, worker heartbeat and notification query availability. Deployment configuration and detailed readiness checks are described in the [operator checklist](R6-RELEASE.md). The API stops accepting requests on SIGINT or SIGTERM and closes database connections after its HTTP server drains.

## Candidate dashboard

The Next.js candidate workspace renders profile completeness and actions, assessment overview and worker checkpoints, recommended next steps, score progression, connected platforms, recent activity, and the detailed assessment. Recommendations are deterministic and use the existing profile completeness rules, consent, platform status, evidence freshness, coverage, and saved feedback. The dashboard reuses the global shell, shared theme, tooltips, alerts, and loading state.

| Endpoint                                           | Candidate-owned data                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/candidate/dashboard`                  | Headline and completeness, up to one cached platform observation per current handle, and the latest 12 projected activity events.                                    |
| `GET /api/v1/report?role=&scoreId=`                | Existing assessment and up to 20 score snapshots for the selected role. History includes stored methodology versions and an optional compatible comparison baseline. |
| `GET /api/v1/candidate/status`                     | Existing status and sanitized worker stage events. Active evaluations continue when the browser closes.                                                              |
| `GET /api/v1/report/assessment.pdf?role=&scoreId=` | Attachment available when the owner’s selected assessment passes the external eligibility check. Next.js streams it through `/candidate/dashboard/assessment.pdf`.   |

A score comparison requires the same candidate and role, distinct runs, sufficient data, matching stored methodology and scoring rules, and compatible component definitions. A recorded baseline outside the 20-item window is revalidated before display. The chart plots the selected scoring configuration and the history list identifies other versions and withheld scores.

The dashboard reuses persisted platform observations and the original fetch timestamp, scoped to the current linked handle and account lifetime. It labels account ownership independently from fetched statistics and self-reported values. Recent activity uses stored run timestamps and allowlisted account events from audit records and recipient notifications. Support updates use available inbox events and follow their existing preference and retention behavior. The API returns event labels and time data without audit metadata, worker logs, ticket text, or recruiter pipeline activity.

Dashboard reads use authenticated ownership, bounded history and activity, fixed query counts and cached evidence. The PDF uses the existing `pdf-lib` dependency, built-in fonts, and local layout. It never fetches external assets. Role and snapshot ownership checks are shared with the private assessment report. Owner downloads use private attachment headers and remain independent of voluntary public scorecard sharing. The PDF reads the selected score, scoped evidence, and advisory feedback without constructing the dashboard’s comparison history or repository advisory view. It normalizes Unicode to NFC and labels glyphs outside the built-in font’s coverage with their bracketed Unicode code points. Overlong fields are labeled when shortened. The report uses the stored score, date, and scoring versions.

## Background collection

Run `npm run dev:worker` locally or `node apps/worker/dist/index.js` after building the workspaces. The worker connects using `DATABASE_URL` and `REDIS_URL`. A trusted producer creates a pending `CollectionRun` in PostgreSQL and calls `enqueueCollectionRun(client, queue, collectionRunId)`. The producer records queue intent and the pending event before publishing a stable BullMQ job ID. The worker derives the candidate from the run. Queue messages carry only the run ID.

The pipeline advances through pending, collecting, scanning, scoring, generating feedback, and done. PostgreSQL stores progress, validated collection events, per-source checkpoints, manual fallback flags, and structured failure codes in `CollectionRun.metadata.pipeline`. Each evidence write and its checkpoint commit together. Recovery skips completed sources, resumes from the saved phase, and reuses an existing score or feedback report. Partial observations survive retries and can support an assessment. An exhausted upstream failure can produce Insufficient Data. Consent withdrawal and unrecoverable worker failures end the run as failed.

An expiring, token-owned Redis lease serializes jobs for a candidate. A PostgreSQL candidate lock also guards admission and writes. An admitted run keeps its claim while waiting on a retry, and the cooldown starts at admission. Consent is rechecked on each attempt, before outbound requests, and before committing evidence. Codeforces pacing and upstream rate-limit windows are shared by workers on the queue. Exponential retry delays stop increasing at the configured cap and are extended when an upstream Retry-After or reset requires more time. [.env.example](../.env.example) lists the worker settings.

`SIGINT` and `SIGTERM` stop intake and drain in-flight work before closing connections. BullMQ recovers a stalled job once. The worker reconciles terminal queue failures into PostgreSQL and republishes missing jobs from saved queue intent. Event and process logs use controlled codes and messages. Credentials, payloads, and submitted URLs stay out of logs. [BullMQ stalled jobs](https://docs.bullmq.io/guide/workers/stalled-jobs) · [BullMQ retries](https://docs.bullmq.io/guide/retrying-failing-jobs)

The `generating_feedback` phase uses the existing score checkpoint to generate or reuse a candidate feedback report. The worker checks current `data_collection` consent before each OpenAI request and again under the candidate lock before saving. Requests use Structured Outputs with `store: false`, per-request timeouts, bounded retries, and an output token limit. A missing key or unsuccessful generation uses deterministic feedback and lets the pipeline complete. [.env.example](../.env.example)

### Advisory repository analysis

The GitHub scanner samples source and test files it already read from a public, accepted repository. Its existing blob checks verify the file bytes against the blob SHA in the commit's tree. A separate bounded sample prioritizes the scanner's implementation, architecture, and test citations. It filters README and prose files, generated files, dependencies, binary content, environment and credential paths, and files with common secret or personal-data patterns. The scanner stores a closed list of structural observations with each selected file path and blob SHA. Raw source stays in the scanner's transient memory.

OpenAI receives only opaque file references, observation codes, and categories inside explicit boundaries. Instructions and the strict response schema are defined in the worker. Requests use the fixed Responses API endpoint with redirects disabled and an empty tool list. The worker validates each selected pair against the sample and renders the advisory text and commit-pinned citations locally. A malformed, incomplete, or unsupported response, exhausted retries, or a missing key uses deterministic findings. An empty sample yields an empty report. The review never runs repository code or commands and has no write path to scores or readiness.

Under the existing candidate lease, the worker reviews only repository evidence selected by the stored score and tied to the current GitHub account revision. It checks collection consent and the account revision before requests and again before saving. It writes the report to `CollectionRun.metadata.codeAnalysisReports` on the transition to `done`. Redis caches validated selections under the candidate, account revision, refresh generation, repository, commit, tree, sample hash, model, prompt version, and schema version. The cache uses the repository TTL. Transient fallback reports do not fill this cache.

The limits apply separately to each repository sample. The repository cap bounds provider requests per run and the shared OpenAI settings cap retries, timeouts, and output tokens per request. The input budget uses serialized request bytes as a conservative token estimate, with a reserve for provider framing. Static sampling is partial and pattern-based. It cannot establish that code builds, tests pass, or unsampled behavior is correct. Secret detection is heuristic, so even when a detector misses a pattern, arbitrary source text, comments, literals, and paths stay outside the model request. [.env.example](../.env.example)

## Collection API and dead-letter recovery

`POST /api/v1/candidate/collect` reserves a run for the authenticated candidate under the PostgreSQL candidate lock. A concurrent or pending run returns 409. A cooldown returns 429 with `Retry-After`. Accepted requests return 202 once PostgreSQL stores the queue intent. The API tries to publish immediately, and the worker republishes missing jobs when Redis is available. `GET /api/v1/candidate/status` reads the candidate's latest run from PostgreSQL and returns progress, manual fallback platforms, and ordered events with controlled messages.

`GET /api/v1/admin/dlq` paginates durable failed runs in the collection queue. Its job IDs remain usable after BullMQ retention expires. `POST /api/v1/admin/dlq/:jobId/retry` rechecks role eligibility, consent, active runs, and cooldown. It creates a successor run and records the administrator and source job in the same transaction. Concurrent replays of one failed job return the same successor. The original failure history remains available.

## Collection evidence cache

The worker reuses validated GitHub, Codeforces, and authorized LeetCode observations with independent TTLs. GitHub checks the current public repository list and default-branch heads. Repository analysis has its own TTL and keys include the repository identity, commit, and tree. Every key includes the candidate, collection consent revision, platform account revision, refresh generation, and the relevant schema version. The candidate execution lease serializes cache fills across workers.

An admitted `forceRefresh` run creates a new cache generation in PostgreSQL. Future runs use that generation even if Redis was unavailable during the refresh. Account updates and relinks change the account revision. The worker validates that revision before writing evidence and again before scoring. Cache hits keep their original observation and scan timestamps and receive run-scoped evidence IDs.

The cache stores allowlisted observations and provenance. Credentials, raw API bodies, source blobs, profile names, and repository descriptions stay outside the cache. Cache errors fall back to guarded upstream collection. Consent, candidate admission, cooldowns, upstream rate limits, and deployment verification still apply. The cache uses a separate Redis client with short command timeouts and defaults to the existing Redis URL. Cache TTLs and the optional cache Redis URL are listed in [.env.example](../.env.example).

The API integration suite runs two Vitest workers. Local measurements after the interruption showed peak PostgreSQL sessions fall from 40 to 18 and observed lock waiters from two to zero. Both benchmark runs passed. Earlier timeouts did not reproduce, and assertion and timeout settings were preserved.

## Candidate evaluation setup

Candidates enter the wizard at `/candidate/onboarding` after account setup or from candidate navigation. `GET /api/v1/candidate/profile` returns the saved `onboardingStep`. The profile update endpoint advances it one step at a time under the candidate lock, starting with a valid target role. Candidates can revisit earlier steps without moving the saved step backward. Profile updates, account verification, manual stats, PDF operations and consent writes use their owner-scoped APIs.

Next.js forwards the signed-in session to Express from the server. Express enforces the candidate role and ownership. The wizard submits to the existing collection endpoint and reads the latest run for progress, fallback and failure states. Queue admission retains the existing consent, active-run and cooldown checks.

## Professional profile API

Owner routes below are relative to `/api/v1/candidate/professional-profile`. They require a Clerk bearer session, the candidate role, and an existing candidate profile. JSON responses use the standard `{ success, data, requestId }` envelope. The onboarding API at `/api/v1/candidate/profile` retains its existing contract. Biography (`bio`), location, and portfolio URL are shared fields.

| Method and path                                                   | Behavior                                                                                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /`                                                           | Read the profile, Clerk name and avatar, linked GitHub reference, records, visibility, and completeness.                                                                                         |
| `PUT /`                                                           | Update one or more of `headline`, `bio`, `location`, `portfolioUrl`, `linkedinUrl`, `availability`, and `openToWork`. Omitted fields retain their values. Send `null` to clear a nullable field. |
| `POST /skills`, `/education`, `/experience`, `/featured-projects` | Create a record and return it with status 201. Read record lists through `GET /`.                                                                                                                |
| `PUT /{section}/:id`                                              | Replace one owned record and return it. Supply the required fields and any optional fields to retain.                                                                                            |
| `DELETE /{section}/:id`                                           | Delete an owned record and return 204. Missing and foreign records return the same 404.                                                                                                          |
| `GET /completeness`                                               | Return the rounded percentage, completed and missing section keys, and a recommendation per missing section.                                                                                     |
| `GET /public-preview`                                             | Return the same payload as an anonymous viewer would see, including while the profile is private.                                                                                                |
| `GET /visibility`                                                 | Return `visibility`, `publicId`, and `consentedAt`.                                                                                                                                              |
| `PUT /visibility`                                                 | Publish with `{ "consent": true }`. Returns the public UUID and consent time. Repeating the request while public preserves the current link.                                                     |
| `DELETE /visibility`                                              | Disable publication and return the private state. A subsequent publication gets a new UUID.                                                                                                      |
| `GET /api/v1/public/profiles/:publicId`                           | Read an enabled profile without a session. Invalid, private, and revoked links return 404.                                                                                                       |

The shared `@devrank/contracts` schemas define the exact request and response shapes. Skills accept `name` and are limited to 40, with Unicode normalization, collapsed whitespace, case-insensitive uniqueness, and a `self_reported` source. Education accepts `institution`, `degree`, `fieldOfStudy`, `startDate`, `endDate`, `currentlyStudying`, and `description` (10 records). Experience accepts `company`, `position`, `employmentType`, `startDate`, `endDate`, `currentlyWorking`, and `description` (20 records). Current education and employment records have an empty end date. Featured projects accept `name`, `description`, `technologies` (up to 15), `repositoryUrl`, `demoUrl`, `startDate`, `endDate`, and `displayOrder` (12 records). Projects carry a `self_reported` source and sort by ascending display order with a stable tie-break. Dates are calendar strings in `YYYY-MM-DD`. An end date requires a start date on or before it. Duplicate skills and record-limit conflicts return 409. GitHub linking and ownership verification use the existing platform APIs.

Completeness assigns equal weight to headline, biography, location, skills, background, links, and employment availability. Education, employment, or a featured project can satisfy background. Portfolio, LinkedIn, or a linked GitHub account can satisfy links. Completeness, declared skills, and featured projects are outside scoring, readiness, and the evaluated evidence pipeline.

Profiles start private. Publishing grants access to the allowlisted preview fields, including subsequent edits to those fields. Public responses include the display name, professional text and links, availability, open-to-work status, skills, education, experience, projects, and a GitHub reference for a verified linked account. Clerk avatars are supplied on the authenticated owner response using the existing identity lookup. Public links omit query strings and fragments. Render profile strings as text and use validated links as navigation destinations. The API performs no URL fetches. Preview and public responses exclude identity and record IDs, email, resumes, tokens, support tickets, and evaluation evidence.

Professional visibility is independent of recruiter discovery, contact sharing, scorecard sharing, and other candidate consents. Owner and public responses use no-store and no-referrer headers, and public responses request search engine exclusion. Redis applies a 60-per-minute profile write limit per candidate and a 120-per-minute public read limit per request IP. Withdrawal is available after exhausting the write limit. Deployments behind a shared proxy should apply edge throttling per client IP. Foreign keys enforce parent relationships, and the API scopes writes to the authenticated owner. Database constraints enforce skill uniqueness, date consistency, and the pairing of public ID and consent timestamp. Candidate row locks serialize record-limit checks and coordinate public reads with withdrawal and deletion.

### Professional profile web routes

The candidate editor at `/candidate/profile` uses server actions to forward the candidate session to the owner endpoints. It validates drafts with the shared contracts and reloads the owner view after a successful mutation so completeness, record order and visibility come from the API. Employment and internships share the experience endpoint and record limit. Featured projects use the API's numeric display order. GitHub account management and target role selection use the existing evaluation setup.

The editor previews the anonymous allowlist through `GET /public-preview` even while private. The public route at `/profiles/:publicId` uses the same presentation, passing only the parsed anonymous response. It forwards no session or cookies to the API. Public HTML and data requests use no-store, and the page uses generic metadata, no-referrer and search engine exclusion. It hides a browser history snapshot before restoring it and reloads the link on restoration. Invalid IDs, private links and revoked links share the unavailable state. Revocation takes effect on the next request. A tab already showing the profile or a copy saved by a viewer can still contain the previously delivered content.

Only GitHub verification is present in the anonymous allowlist. The candidate's Clerk avatar, target role, other platform connections, account details and assessment data remain in signed-in surfaces. Legacy portfolio URLs that fail the professional link contract are omitted from the editor response. The persisted onboarding value is preserved.

## Account settings

See [R4 privacy, retention, recruiter decisions and rollout](R4-PRIVACY.md) for conversion, deletion, policy renewal, invitation recovery and review conflicts.

Authenticated candidates, recruiters and admins can open `/settings` from the Clerk account menu. Clerk owns profile identity, the verified primary email and available sign-in controls. DevRank displays the current app role from its authenticated account API. The Security link opens the Clerk Security panel with the sign-in and device controls available to that identity. Clerk's Account panel manages identity and connected sign-in providers. Candidate settings use the existing candidate API for each of the six data permissions, professional profile visibility and scorecard sharing. Scorecard links can be revoked in settings, and candidates choose the snapshot to share in their evaluations. The existing platform API handles linking, replacing a handle, unlinking and ownership checks. Settings display the stored last successful synchronization time when one is present.

Notification preferences are opt-in and scoped to the authenticated DevRank user. Candidates see all six event types. Recruiters see application updates, support replies and recruitment activity. Admins can opt into support replies and status changes. The shared `NotificationPreferencesSchema`, `UpdateNotificationPreferencesSchema` and `NOTIFICATION_EVENTS_BY_ROLE` govern in-app delivery. Theme choices use the existing browser-local `devrank-theme` preference and system appearance resolution.

| Method and route                               | Behavior                                                                                                                                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/account/settings/notifications`   | Read the role's boolean notification preferences. Accounts without a stored row see false defaults.                                                                                                                             |
| `PATCH /api/v1/account/settings/notifications` | Set a nonempty subset of the signed-in account's available events. Omitted preferences retain their values. Unknown fields return 400 and role-restricted fields return 403. The limit is 20 requests per account per minute.   |
| `GET /api/v1/account/settings/export`          | Download the authenticated owner's versioned JSON. The limit is three exports per account per minute. The Next.js `/settings/export` route proxies the attachment with fixed response headers and preserves the retry interval. |

The additive `AccountNotificationPreferences` table has one optional row per user and false defaults for all event flags. Reads leave missing rows untouched. The API derives ownership from the verified session and upserts only validated event fields.

The JSON export uses explicit field selection for account details, candidate profile records, consent, linked platforms, assessment summaries, a resume record when present, recruiter applications, owned job postings, and the user's own support messages. Candidate resumes can also be downloaded separately through the existing authenticated PDF route. Exported URLs omit query strings and fragments, and legacy URLs containing credentials are excluded. The export omits Clerk credentials and account metadata, invitation and share tokens, verification challenges, raw collection payloads, audit details, administrative review notes, staff replies, and other candidates' records. Responses use private, no-store caching. The attachment also uses a fixed filename, content type and a sandboxed content security policy.

Account deletion requests use the existing private support form and ticket history. Keep **Allow users to delete their accounts** disabled in the Clerk Dashboard under **User & authentication → User model** while deletion is handled through support. DevRank hides Clerk's delete section within settings, and the Clerk instance setting governs self-service deletion at the provider. [Clerk user model settings](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options#user-model)

## Notification centre

The header bell shows five recent notifications. The authenticated `/notifications` page offers All and Unread views, category filters, cursor pagination, read and delete actions, and a settings shortcut. The browser sends same-origin requests to a Next.js route handler that forwards the current Clerk session to Express. The bell refreshes the unread count every 60 seconds while visible. Opening the bell fetches recent items. The open bell and first inbox page refresh on the same interval. Focus and visibility changes refresh stale data, repeat requests are throttled, and successful mutations trigger a refresh. Hidden tabs pause polling and unmounts cancel pending reads. Temporary errors preserve previously loaded data and increase the retry interval.

| Method and route                         | Behavior                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/notifications`              | List notifications newest first. Accepts `status` (all, unread, read), `category`, `cursor` and `limit` from 1 to 30. Returns `items` and `nextCursor`. |
| `GET /api/v1/notifications/unread-count` | Return the current account's `unreadCount`.                                                                                                             |
| `PATCH /api/v1/notifications/:id/read`   | Set the read timestamp once. Repeated reads of the same notification succeed.                                                                           |
| `PATCH /api/v1/notifications/read-all`   | Set the read timestamp for the current account's unread items.                                                                                          |
| `DELETE /api/v1/notifications/:id`       | Remove one owned notification.                                                                                                                          |

Every operation scopes the query to the account derived from the verified session. Individual operations return 404 for unavailable or foreign IDs. Redis limits reads to 90 and writes to 30 per account per minute. Shared Zod contracts constrain filters, cursors, IDs and internal destinations. Notification templates contain fixed text and allowlisted route paths with validated identifiers. Ticket and application content, evidence, private pipeline information, credentials and invitation tokens stay in their existing authorized surfaces. Responses use private, no-store caching. The proxy rejects cross-origin mutations.

### Event coverage

| Recipient                        | Committed source                                                                                                                          | Preference                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Candidate                        | Worker evaluation completion or terminal failure after evaluation starts, including terminal infrastructure failures before startup       | Evaluation completion or failure |
| Candidate                        | Platform ownership by destination challenge or Clerk OAuth, and removal of verification when a verified handle changes or is disconnected | Platform verification updates    |
| Candidate or recruiter applicant | Approval, rejection, and original or reissued invitation availability                                                                     | Recruiter application updates    |
| Recruiter                        | A stage transition in the recruiter's owned hiring pipeline                                                                               | Recruitment activity             |
| Ticket owner                     | Staff replies and actual status changes                                                                                                   | Support ticket replies           |
| Admin                            | A ticket owner replies on an active request                                                                                               | Support ticket replies           |
| Admin                            | New recruiter applications, new support tickets, and terminal evaluation worker errors or stalls                                          | Staff work items                 |

The current hiring pipeline has no candidate-visible outreach event. Its stage transitions, scores, ratings and feedback stay in the recruiter workspace. The candidate recruitment activity preference remains available for future candidate-facing sources. Invitations still use the existing private sharing and acceptance flow. Account security communications are handled separately through the existing Clerk and support channels.

### Persistence and delivery

The source transaction stages an event for each eligible recipient alongside the business write. If the outbox insert fails, a PostgreSQL savepoint permits the same transaction to persist those recipients in `NotificationRecovery`. Either the outbox or the recovery write must succeed for the source transaction to commit. A database failure that prevents both writes also prevents the source commit. Existing evaluations continue to use BullMQ retries and saved checkpoints. Events lost before this migration have no stored event to replay.

The collection worker polls every 10 seconds and transfers up to 50 recovery rows into the outbox per batch. Full batches can continue for up to five batches with a two-second deadline for starting another batch. See [R5 telemetry and shutdown behavior](R5-OPERATIONS.md#notification-recovery). Transfer and removal from recovery commit together, and a transfer failure leaves the rows available for the next poll. The worker then processes up to 50 outbox rows with `FOR UPDATE SKIP LOCKED`. New event timestamps are UTC even when the PostgreSQL session uses another timezone. Delivery checks current role eligibility and preferences again. The notification insert and processed marker commit together. A failed insert retains the event for bounded exponential retry. The notification path runs independently from BullMQ evaluation retries. Recipient and event-key uniqueness protects staging, transfer and delivery from duplicates. Processed outbox records protect deleted notifications from being recreated on replay during retention. The inbox shows the last 90 days. The worker prunes older inbox, outbox and recovery rows in indexed, bounded batches. Account deletion cascades to all three tables.

## Candidate reports and evidence

| Endpoint                         | Access and behavior                                                                                                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/report`             | Candidate owner. Returns the selected exploration, supported score, component coverage, its stored comparison, up to 20 recent snapshots for that role, evidence, feedback, and code analysis. |
| `GET /api/v1/candidate/evidence` | Candidate owner. Returns just the scored evidence, provenance, and missing or unavailable coverage.                                                                                            |

The report, evidence, and `GET /api/v1/report/assessment.pdf` endpoints accept `role` and `scoreId` filters. An explicit score ID outside the candidate's scope returns 404. Evidence joins use the candidate, collection run, and the score's stored provenance. Reports distinguish account ownership from evidence origin and verified deployment reachability. Provider and deterministic advisory findings are labeled independently of the score. Unavailable component values are `null` on read, and historical snapshots retain the original stored representation. Report and evidence responses use `Cache-Control: no-store`.

[R3 publication and rollout](SCORING.md#supported-assessments-and-publication-formula-v3) uses the existing immutable snapshot JSON. Private reports keep V2 and advisory text. Eligible PDFs, public scorecards and recruiter reads use the independently evaluated V3 subset when present. Publication requires a finalized run. Score retries and history pins keep the original snapshot. Current consent and proof checks still apply on each read.

## Public scorecards

Candidates set `scorecard_sharing` through `PUT /api/v1/candidate/consents`. `POST /api/v1/candidate/scorecard/share` accepts optional `scoreId` and `expiresInSeconds` fields and returns the token, public path, and expiry. The URL pins one immutable snapshot. Each candidate has one active link. Creating a new link rotates the token. `DELETE /api/v1/candidate/scorecard/share` and withdrawal of `scorecard_sharing` each revoke it. Restoring consent requires creating a new link.

`GET /api/v1/public/scorecards/:token` accepts the bearer URL without a session. It exposes role, eligible assessment values, an aggregate coverage count, verified platform names, formula and rule versions, evidence freshness, timestamps, insufficient-data status, and expiry. The API rechecks collection consent, sharing consent, captured attribution and current direct proof. A previously published snapshot with ineligible evidence carries a withholding reason and null assessment values. Missing, invalid, expired, and revoked tokens return 404. PostgreSQL stores an indexed SHA-256 digest of a 256-bit random token. The API returns the raw token at creation and uses no-store and no-referrer headers on public reads. Configure proxy and access logs to redact public scorecard paths, which contain bearer tokens. Recipients may retain a copy after revocation. [.env.example](../.env.example)

## Private PDF resumes

| Endpoint                                                      | Access and behavior                                                                                                                                                                             |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/candidate/resume`                               | Candidate owner. Upload or replace one PDF using a raw `application/pdf` body. An optional `X-Resume-Filename` must be a plain PDF filename. Returns an opaque ID, byte count, and upload time. |
| `GET /api/v1/candidate/resume`                                | Candidate owner. Downloads the current resume as an attachment.                                                                                                                                 |
| `GET /api/v1/candidate/resume/status`                         | Candidate owner. Returns whether a resume exists and the configured upload size limit.                                                                                                          |
| `DELETE /api/v1/candidate/resume`                             | Candidate owner. Deletes the bytes and ends access.                                                                                                                                             |
| `GET /api/v1/recruiter/candidates/:candidateProfileId/resume` | Authenticated recruiter who owns an open job with the candidate in its pipeline. Each read also requires active `resume_sharing` consent.                                                       |

Resume sharing is off by default and independent of scorecard sharing, recruiter discovery, contact sharing, and collection. Changes through `PUT /api/v1/candidate/consents` take effect on subsequent downloads. Recruiter requests without access receive the same 404 as a missing resume. Downloads use a fixed filename, attachment disposition, no-store, and no-sniff headers.

The API validates the MIME type and request size, PDF signature and cross-reference structure, and page tree. It rejects encrypted PDFs, incremental or hybrid revisions, and known active features such as JavaScript, embedded attachments, launch actions, and unsafe link schemes. PDF bytes live in a private PostgreSQL table under generated IDs. Request filenames are never used as storage paths. Replacing or deleting a resume is transactional, and deleting the profile cascades to the resume. Resumes are outside the worker and OpenAI inputs.

Structural validation and active-content filtering cover specific PDF features. Malware scanning and full PDF conformance validation require separate controls. Storage protections depend on the database deployment, including at-rest encryption and backup retention. Deletion removes the live record. Copies already downloaded and retained backups follow their own retention policies. [.env.example](../.env.example)

## Recruiter jobs and candidate discovery

| Endpoint                                      | Access and behavior                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/v1/recruiter/jobs`                 | Create an owned job with a target role, requirements, optional score and readiness criteria, and a blind-review setting. |
| `GET /api/v1/recruiter/jobs`                  | List and filter the recruiter's jobs.                                                                                    |
| `GET /api/v1/recruiter/jobs/:id`              | Read an owned job.                                                                                                       |
| `PATCH /api/v1/recruiter/jobs/:id`            | Edit an owned draft or open job.                                                                                         |
| `POST /api/v1/recruiter/jobs/:id/close`       | Close an owned job. Repeating the request returns the closed record.                                                     |
| `GET /api/v1/recruiter/candidates`            | Search and page through opted-in candidates.                                                                             |
| `GET /api/v1/recruiter/candidates/:id`        | Read an opted-in candidate's assessment projection using the reference and review context from discovery.                |
| `GET /api/v1/recruiter/candidates/export.csv` | Export up to 500 candidates using discovery filters and sort order. `X-Export-Truncated` indicates additional matches.   |

Discovery supports `jobId`, `targetRole`, `experienceLevel`, `minScore`, `minDataTrust`, `readiness`, `verifiedPlatform`, `freshness` (fresh, stale or unknown), `evidenceAvailable`, `skills`, `search`, `sort`, `page`, and `limit`. Sort accepts `score` (default), `trust`, or `recent`, each descending with a stable reference tie-breaker. Comma-separated `skills` require every listed skill. Search matches technical skills and roles, and names in named review. A job context applies its role, experience, minimum score, and accepted readiness criteria. Skill overlap shows which job requirements are supported by the sampled repository evidence. It describes evidence coverage, which may be incomplete. Score order groups compatible revisions within each role. Unknown policies are unranked. Discovery uses the published snapshot for the candidate's current target role and checks the current discovery grant in PostgreSQL for every read and export.

General discovery defaults to blind review. An owned job with blind review enabled forces it in list, detail, and export regardless of the `blindReview` query value. In blind review the API uses opaque references scoped to the recruiter and job context. It projects only technical assessment fields and suppresses identity, contact access, identifying links, and untrusted evidence and feedback text. Similar technical profiles can still be correlated with information obtained elsewhere. Named detail exposes contact email only with current `contact_sharing` consent. Resume access continues to require its separate grant and an open, owned non-blind job-pipeline relationship. The recruiter resume endpoint accepts `jobId` to bind access to a specific job and denies blind requests.

CSV export omits contact details and private evidence, quotes fields, and neutralizes formula-like values. Successful requests record the recruiter, job context, blind mode, count, and truncation without storing exported content. Consent withdrawal blocks subsequent reads and exports. Previously downloaded files remain with their recipients.

### Recruiter comparison, pipeline, and calibration

| Endpoint                                                 | Behavior                                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/recruiter/compare`                         | Compare two to five discovery references in the context of an owned job.                                          |
| `POST /api/v1/recruiter/jobs/:id/pipeline`               | Shortlist a candidate for an open job. A repeated shortlist returns the existing entry.                           |
| `GET /api/v1/recruiter/jobs/:id/pipeline`                | List consented entries with stage history, pagination, and private feedback in named review.                      |
| `PATCH /api/v1/recruiter/jobs/:id/pipeline/:candidateId` | Update the stage, notes, interview feedback, or recruiter rating. Use `expectedStage` for optimistic concurrency. |
| `POST /api/v1/recruiter/candidates/:id/decision`         | Record `interview`, `accept`, or `reject` for a supplied `jobId`.                                                 |
| `GET /api/v1/recruiter/jobs/:id/pipeline/export.csv`     | Export up to 500 consented records with stage, rating, outcome, and timestamps.                                   |
| `GET /api/v1/recruiter/calibration`                      | Read the recruiter's aggregate score-to-hiring correlations.                                                      |

Comparison displays the published assessment for the job role, including readiness and component coverage. Only assessments with matching formula, rule version, rule fingerprint, and component configuration can be compared numerically. Where the snapshot has insufficient evidence, the overall score is null. Per-component coverage distinguishes a measured zero, a lower bound, missing evidence, and unavailable evidence. A skill gap means the scan did not confirm a job skill. Verified platform entries refer to ownership checks captured in the assessment.

If OpenAI is configured, it receives anonymous, server-rendered facts and can select their order. Names, references, links, job text, notes, and raw evidence stay in DevRank. The API checks eligibility before requests and again before returning the result. Invalid selections and provider failures fall back to deterministic highlights.

Stages progress from shortlisted to screening, interview, offer, and hired. Any nonterminal stage can transition to rejected. An accept decision records hiring from offer. Interview and offer transitions require a named review and active outreach consent. Shortlisting and internal screening use discovery consent. Job and candidate locks serialize mutations with job settings and consent changes. The shortlist pins the available score snapshot, and audit events record stage transitions and feedback changes. Reviewers can read closed pipelines and exports while consent remains active. Closed jobs reject pipeline updates.

Blind review uses job-scoped references and suppresses identifying fields and private text. Recruiter resumes require active discovery and resume-sharing consent on an open, owned, named pipeline. The pipeline APIs expose no contact fields. Named discovery detail continues to enforce contact-sharing consent independently. Pipeline CSV excludes private notes and interview feedback and uses the discovery CSV escaping rules. Consent changes apply on subsequent requests. Previously issued downloads and technical signals that can be correlated externally remain privacy limits.

## Identity and release verification

[R2 platform ownership, external assessment eligibility and deployment steps](R2-PLATFORM-OWNERSHIP.md)

The API looks up local users by Clerk subject and only uses verified primary email for email-dependent flows. Email conflicts require operator review of the Clerk identity and local account ownership. Invitation acceptance locks the PostgreSQL user row before checking the role, verified email, application ownership, expiry and single-use state. The Next.js server forwards bearer tokens to the API. The API requires a session ID in the verified token and rejects Clerk sessions with pending tasks. Express sends no cross-origin access headers and uses no-store and no-sniff response headers.

The Day 30 audit records the conditions used to exercise the API, worker, cache, and browser, along with the remaining provider and deployment requirements. [Release audit](RELEASE-AUDIT.md)

## Recruiter applications and workspace access

New developer sessions initialize a candidate profile through `POST /api/v1/auth/developer` and enter the existing evaluation wizard. The account role picker and `POST /api/v1/auth/role` have been retired. Existing workspace access follows the persisted account role.

| Endpoint under `/api/v1`                        | Behavior                                                                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `POST /recruiter-applications`                  | Submit a validated declaration and form with the verified email from the signed-in identity.                                       |
| `GET /recruiter-applications/me`                | Read the latest status for the current account.                                                                                    |
| `GET /admin/recruiter-applications`             | Page through applications, optionally filtered by status.                                                                          |
| `GET /admin/recruiter-applications/:id`         | Read the complete submission, internal review notes, audit history and associated invitation.                                      |
| `POST /admin/recruiter-applications/:id/review` | Record a Pending decision once. Approval creates the invitation within the same transaction. Rejection permits a fresh submission. |
| `POST /admin/invitations`                       | Reissue a revoked or expired invitation using an approved application ID. Active and consumed tokens cannot be replaced.           |
| `POST /auth/invitations/accept`                 | Consume the token, create the recruiter profile and transition the candidate in one transaction.                                   |

The migration adds an application record and a nullable, unique application link on invitations. Partial unique indexes enforce one active application per account and preserve email uniqueness among legacy invitations. A legacy invitation remains redeemable with its original verified email. Application-linked invitations also require the original account ID. Existing recruiter jobs and candidate profiles retain their IDs and relationships. The API keeps the existing admin-only invitation list and revocation endpoints.

The form saves account-scoped draft fields in the current tab. Admins copy tokens from the application detail page and share them privately. Approval records the administrator’s decision on applicant-supplied information. Applicant responses omit review notes and tokens. Submission, review, reissue and acceptance share a Redis limit of 20 attempts per authenticated account per minute.

### Support tickets

Express mounts the support router at `/api/v1/support` and its administrator
variant at `/api/v1/admin/support`. Account queries scope reads and replies to
the synchronized Clerk user ID. Guest records have no owner. PostgreSQL stores
messages and a unique submission digest for safe retries. Redis limits support
writes. Staff mutations and their audit entries share a database transaction.
Existing guest replies remain staff notes. Guest drafts are stored separately from notes using a nullable response state. An administrator can record an external mailbox failure or confirm a manual send against the matching active guest ticket and draft. The API sends no mail. Only admin detail includes response IDs and outcome fields. See [guest handling](R6-RELEASE.md#guest-responses-and-invitations).

By default, the guest write limiter keys on the API socket peer. To use a per-client bucket behind Next.js, restrict web access to an ingress that discards incoming `X-DevRank-Client-IP` and replaces it with its verified client IP. Enable `TRUST_EDGE_CLIENT_IP=1` on Next.js. The guest support action and server-rendered public profile and scorecard pages forward a single validated address, and Express honors it only when the immediate peer matches an explicit address or CIDR from `TRUSTED_PROXY_ADDRESSES`. Any API ingress on that list must sanitize incoming forwarding headers. Leave the settings unset if that trust chain cannot be enforced and apply per-client edge throttling. Authenticated support requests use the account bucket. See the [operation inventory](R5-OPERATIONS.md#request-budgets) for account and visitor budgets.
