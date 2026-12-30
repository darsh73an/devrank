# DevRank — 30-Day Execution Progress

**Current Day:** Day 30

**Overall Status:** Final planned feature milestone completed locally · Provider-backed release checks and human validation pending

## UI/UX redesign · Day 4 · Public and shared screens

The starting point was the clean Day 3 milestone at `3824dae`, which passed 732 tests. Home now presents separate developer and recruiter entry actions. It explains what an assessment shows and how candidates choose what to share. Methodology puts role weights, evidence coverage and readiness ahead of technical detail. The published weights are checked against every seeded role rule. Shared scorecards use the assessment summary treatment and link to methodology. Public links retain their limited fields and cache and revocation rules.

Contact uses one selector organized around the four existing support topics. Guests see tracking limits before submission. Signed-in users can open the ticket from its confirmation, filter their own requests and read the conversation on a narrow screen. Ticket replies remain limited to open and in-progress requests. Recruiter access brings the application status and invitation steps forward and preserves the verified-email application and invitation flow.

Settings keep seven sections, with a desktop section rail and a keyboard-accessible selector on narrow screens. Privacy copy explains the independent permissions, publication and scorecard controls. Notification preferences have inline feedback and a way to revert the current draft. The bell shows unread counts, category context and a preferences shortcut with scrolling confined to recent items. Account and recovery screens reuse the shared controls and headings.

The first-time walkthrough found that the previous home page made recruiting a navigation-only choice, contact placed duplicate category controls before the form, and personal tickets depended on a wide table. The new layout puts both entry paths in the hero, lets a visitor begin their request from one category selector, and keeps ticket subject and status visible in stacked rows. Settings use a disclosure with actual section links on narrow screens. A keyboard check also caught lost focus after dismissing the profile preview, so dismissing it now restores focus to its trigger.

Chromium exercised public entry and sign-in return URLs, candidate assessment history and saved setup, profile preview, consent changes, export and shared-link revocation, recruiter discovery and pipeline review, recruiter application submission and invitation redemption, admin decisions and support replies, and notification filtering, recovery and preferences. The review opened captured frames at 320, 375, 768 and 1440 px in both themes. It checked document overflow, long email wrapping, dialogs, reduced motion, drawer and bell dismissal, keyboard focus, and a scrollable bell at 320 × 360 px. The screenshot archive and absolute-path index are at `/home/darshan/DevRank-UI-Review/day-4/`.

The final full suite passed 739 tests on disposable PostgreSQL 16 and Redis 7 (18 contracts, 145 web, 277 API and 299 worker). Repository typecheck, lint, format check, `git diff --check` and the isolated production build passed. Next.js reported warnings about the cold build cache, Webpack cache serialization and ESLint plugin detection. Browser checks used synthetic identities and API responses, including stand-ins for Clerk controls. The temporary fixture, Chromium instances, disposable stores and isolated build directory were removed. Existing development services and prior review archives were retained. Human visual acceptance, live provider checks and production sign-off remain pending.

## UI/UX redesign · Day 3 · Recruiter and admin workspaces

The starting commit was `48ff9fb` with a clean working tree. Day 2’s verified baseline was 728 tests. The audit followed role routing and the Express contracts for listings, discovery, comparison, pipeline, calibration, application review, invitation lifecycle, support and operational replay. It found clipped mobile hiring tables, a creation form rendered beside every job list, candidate detail below the discovery filters and review actions below the full application. Invitations lived inside application review. Monitoring and dead-letter retry were available through the admin API.

Recruiter jobs now open with searchable listings, visible status and updated dates, and links to job-specific discovery and pipeline. Creation and editing use focused forms, inline validation and draft protection. Closing keeps the existing confirmation and pipeline-history destination. Discovery puts search above a keyboard-accessible filter panel and uses candidate rows with readiness, confidence, freshness and expandable evidence. Candidate detail leads with assessment evidence and limitations. Comparison aligns compatible metrics and fits two candidates at 320 px, with local scrolling for additional columns. Pipeline groups the current page of results by its actual stages and puts the selected candidate’s review first. Calibration explains the existing reporting and sample-size rules.

The admin overview links to applications and support and reads the existing evaluation metrics and paginated dead-letter endpoints. Its retry confirmation uses the existing replay action. The application queue groups the applicant and company so status remains visible at narrow widths. Review and invitation controls have direct jump links, and approved applications show masked invitation controls, expiry, and the existing revocation and replacement operations. The support queue uses the existing counts, filters and priority, and ticket detail presents the conversation before reply and settings. Guest responses remain internal. The role-aware shell, permissions, scoring logic, backend APIs and migrations remain in place.

The browser fixture used synthetic identities and HTTP responses. Chromium exercised recruiter access, listing validation and draft protection, job create/edit/close, discovery filters and pagination, shortlist, comparison, CSV downloads, blind detail and pipeline views, a stage decision and the insufficient-sample calibration state. Admin checks covered unauthorized routing, application approval and rejection, invitation masking, revocation and replacement, support replies and priority/status changes, and dead-letter retry. The rendered blind views omitted candidate identity and contact controls. Operational rows omitted candidate identifiers, and retained invitation screenshots kept tokens masked.

The review archive contains 68 baseline and 168 redesign screenshots at `/home/darshan/DevRank-UI-Review/day-3/`, with an absolute-path index in `screenshots.txt`. The baseline used 375 and 1440 px. The redesign was inspected at 320, 375, 768 and 1440 px in light and dark, including the mobile drawer, filter panel, empty states and decision controls. Visual review led to a comparison table that fits two candidate columns at 320 px and queue layouts that keep the item link and status at the start of narrow tables. Provider-backed Clerk checks and human usability review remain pending.

The full suite passed 732 tests on disposable PostgreSQL and Redis (18 contracts, 138 web, 277 API and 299 worker). The focused rerun passed 22 tests after correcting an import and the Next.js page props type. Repository typecheck, lint, format check, the isolated production build and `git diff --check` passed. Next.js reported the existing ESLint plugin detection warning. The temporary fixture servers, PostgreSQL and Redis instances, and build workspace were removed. The review archive was retained.

## UI/UX redesign · Day 2 · Candidate experience

The dashboard leads with the action for the current evaluation state and a compact role, score, readiness and evidence-confidence summary. New candidates see the path to an assessment. Score history has a role selector, labeled chart and linked snapshot list. Comparisons use the existing compatibility data. Recommendations, platform ownership and sync information, activity, report evidence, sharing and owner exports remain available from the dashboard.

The professional profile gives identity, backend completeness and publication controls priority. Focused editors keep drafts during section switches and failed saves. Preview and the allowlisted public profile share the same identity and section components. Profile publication, recruiter discovery and scorecard sharing use their existing permissions.

Evaluation setup keeps the saved eight-step sequence. Narrow screens use a step selector, desktop shows saved steps, and each step has contextual guidance and predictable navigation. Review distinguishes required inputs from optional evidence. Evaluation status shows the actual queue status, worker checkpoints, retry and the results link. Browser testing caught a toast covering a mobile wizard button, so the wizard now reports mutations inline.

The starting commit was `a95757d`. Day 1's recorded full run passed 725 tests across contracts, web, API and worker. Day 2's manual browser workflow used a loopback fixture for identity and API responses. It exercised role selection and saved-step restoration, an ownership conflict and a successful verification, optional skips, consent and revocation guidance, submission, polling, failure, retry and completion. It also exercised skill CRUD, public preview and keyboard focus, publication and revocation, anonymous no-store headers, score-history filtering and comparison, and the PDF attachment route with fixture bytes.

Chromium retained 36 baseline screenshots at 375 and 1440 px and 160 redesign screenshots across 20 views at 320, 375, 768 and 1440 px in light and dark. The screenshots and review sheets are outside the repository at `/home/darshan/DevRank-UI-Review/day-2/`. The redesign viewport matrix passed document overflow checks and was visually inspected. The review led to shorter narrow-screen role cards, a more compact status area and earlier placement of the retry and result actions.

The focused candidate run passed 43 tests. The final full run passed 728 tests on disposable PostgreSQL and Redis, with 18 contracts, 134 web, 277 API and 299 worker tests. Repository typecheck, lint, format check and `git diff --check` passed. Browser testing used synthetic provider responses and fixture PDF bytes. The API tests exercised actual PDF generation and owner access, profile publication rules, resume access and compatible score changes. Live Clerk, external verification providers and live scoring jobs were outside browser verification.

The isolated production build passed. Next.js reported its existing ESLint plugin detection warning. The fixture web and API processes and dedicated Redis were stopped. The disposable database and build workspace were removed, and the screenshot archive was retained.

## UI/UX redesign · Day 1 · Global design system and navigation

Candidate, recruiter and admin workspaces share a desktop sidebar with a saved compact preference, a contextual header and a modal mobile drawer. Role links use the existing routes. Recruiter links retain the selected job and applicable blind-review setting, and nested admin applications indicate the parent section. Candidate assessment history links to the existing dashboard section. Settings and notifications use the shared shell. The public header keeps Home, Methodology, Contact, recruiter access and sign-in or account actions in a responsive layout.

Shared page containers, headings, section headings and toolbars align workspace content and actions. Neutral light and dark surfaces use the existing semantic status colors and green accent. The admin application list scrolls its table locally and uses the shared empty state when there are no rows. The existing progress bar and route loading boundaries continue to drive loading feedback.

Chromium captured 25 [baseline screenshots](docs/screenshots/day1/before) at 375 and 1440 px and 46 [redesign screenshots](docs/screenshots/day1/after) at 320, 375, 768 and 1440 px, in both themes. The redesign set includes drawers, compact sidebars, account menus and notification dropdowns. The fixture used synthetic identities and isolated API responses. The account control was a Clerk stand-in. The baseline recruiter fixture shows its API error state, while the redesign capture uses a corrected fixture envelope and shows the empty listing state.

Fixture navigation exercised the public links and recruiter sign-in redirect, candidate dashboard and assessment history links, all four recruiter views, nested admin applications and support, settings, the notification inbox and mark-all action, and account menu navigation and fixture sign-out. Browser checks covered the drawer's Enter and Escape behavior, backdrop dismissal, scroll locking, focus restoration, compact persistence and tooltips, nested and query-based current states, and reduced-motion navigation progress. A final dropdown check at desktop width and at 320 px verified that the notification tooltip no longer covers the Mark all as read action.

The focused navigation and notification run passed 23 tests. The final full suite passed 725 tests on a disposable PostgreSQL database and a dedicated Redis instance, with 18 contracts, 131 web, 277 API and 299 worker tests. Repository typecheck, lint, formatting, the isolated production build and the diff whitespace check passed. The fixture web and API servers and dedicated Redis instance were stopped, and the disposable test database was removed.

Provider-backed Clerk verification and deeper page content work remain for follow-up. This pass leaves database migrations, authorization, scoring and product workflows outside the redesign.

## Production improvement roadmap · Day 7 · Final integration and readiness

Notification events now survive a failed outbox insert through a recipient-scoped recovery table written in the same transaction as the source action. The existing worker transfers recovery rows and rechecks preferences before delivery. UTC outbox defaults fix delayed delivery when PostgreSQL runs in a non-UTC timezone. Tests cover replay after an insert failure, duplicate suppression, account isolation and preference changes.

The integration audit sequenced Prisma reads in profile, assessment and scoring transactions and verified the traced profile and report regressions without the PostgreSQL client warning. Stall recovery tests synchronize on the deployment phase and BullMQ's terminal result, then assert the persisted outcome. Their crash fixture expires the abandoned Redis locks explicitly. Production evaluation retry settings are unchanged.

The API now rejects pending Clerk sessions. Guest support can distinguish clients through an explicitly configured ingress and API trust chain. Account settings accommodate long identity fields, and assessment PDFs identify unsupported glyphs with Unicode code points. The PDF downloads use the selected snapshot and omit comparison history from the download query path.

**Database verification.** All 16 migrations applied on disposable PostgreSQL and on the configured loopback development database. Both reported no Prisma schema drift. Counts and full-row fingerprints matched across 28 existing development tables before and after the additive migration.

**Automated verification.** The full suite passed 718 tests (18 contracts, 124 web, 277 API and 299 worker), up from 711 on Day 6. After fixing Prisma's nested professional-profile reads, 59 targeted tests passed with query tracing and no concurrent-query warning. Both stalled-job tests passed 12 consecutive focused runs after controlling lock expiry. Repository typecheck and the isolated production build passed.

**Browser verification.** Chromium checked candidate, recruiter and admin pages against the local API with fixture identities. Before the reboot, 26 page checks passed at 320 px across both themes. After resuming, 90 additional checks passed at 375, 768 and 1440 px across both themes. The resumed run checked narrow layouts, active navigation, hamburger and notification keyboard interaction, focus restoration and reduced motion. It downloaded an assessment PDF, exercised the personal-data export boundary, and saved, published and revoked a professional profile against disposable PostgreSQL.

**Runtime and performance.** With recovery blocked by a PostgreSQL constraint, the worker left the committed recovery row intact. After the constraint was removed, a fresh worker delivered exactly one notification. The loopback fixture measured 30 warmed requests per endpoint. Median times were 6.2 ms for dashboard context, 4.2 ms for the professional profile, and 8.6 ms for the assessment PDF. These measurements exclude Clerk network calls. Lint, repository-wide formatting and `git diff --check` passed.

**Release boundary.** Local verification uses synthetic identities and provider fixtures. The configured Clerk instance must be checked with isolated provider-backed candidate, recruiter and administrator accounts. Confirm the provider's self-deletion setting before release. [Deployment checklist](README.md#production-deployment-checklist) · [Release audit](docs/RELEASE-AUDIT.md)

## Production improvement roadmap · Day 6 · Candidate dashboard and actionable insights

The dashboard now shows professional profile completeness, role-specific assessment results, worker checkpoints, prioritized actions, comparable score progression, platform evidence and recent account activity. The detailed view retains component scoring, evidence and advisory feedback, JSON export, and scorecard sharing controls. A private, branded assessment PDF uses the selected snapshot’s authorized data. [Dashboard architecture](docs/ARCHITECTURE.md#candidate-dashboard)

The dashboard reuses scoring and readiness rules, worker stages, profile completeness, notification preferences and platform observations. Two private read endpoints supplement the existing report and status APIs. No database migration or additional AI inference is required.

**Automated verification.** The full suite passed 711 tests (18 contracts, 120 web, 274 API, 299 worker) on disposable PostgreSQL and Redis. The web suite and focused tooltip checks passed after correcting a browser-rendering issue. Typecheck, lint, formatting, the isolated production build and `git diff --check` passed.

**Browser verification.** Chromium passed 40 fixture combinations across 320, 375, 768 and 1440 px in both themes, covering no assessment, one assessment, multiple assessments, failed evaluations with insufficient evidence, and incomplete profiles. Dark checks used reduced motion. The checks also exercised chart focus and Escape, role selection, score comparison, PDF download, report recovery, and the existing bell and mobile menu. The browser used fixture identity and API responses. API integration tests exercised real PostgreSQL ownership and privacy boundaries.

## Production improvement roadmap · Day 5 · Notification centre

Candidates, recruiters and admins have a notification bell and an authenticated inbox at `/notifications`. The inbox supports unread counts, category and unread filters, cursor pagination, read and delete actions, and a shortcut to account preferences. The existing six role-scoped preferences retain their values and false defaults. Browser polling pauses in hidden tabs and refreshes after actions or on focus.

Coverage includes terminal worker evaluation results, platform verification changes, recruiter application decisions and invitation availability, recruiter-owned pipeline stage transitions, support activity, and staff operational alerts. Pipeline information stays in the owning recruiter workspace. Candidate hiring notifications depend on an explicit candidate-facing source event. [Event coverage and API](docs/ARCHITECTURE.md#notification-centre)

The additive `20261215020000_notification_centre` migration adds indexed inbox and outbox tables with recipient-level event deduplication and 90-day retention. It passed on an empty disposable database and on a populated Day 4 disposable schema. The configured local PostgreSQL database then accepted the migration. Row counts and fingerprints matched across seven existing tables, and Prisma reported 15 applied migrations with no schema difference. The existing worker retries failed notification inserts independently of evaluation jobs. A built-worker smoke test delivered a staged event through the running poller.

**Automated verification.** 703 tests passed across the final workspace results (18 contracts, 114 web, 272 API and 299 worker). The full run found a stale Day 4 copy assertion. After correcting it and the browser findings, the web suite passed separately. Typecheck, lint, formatting, the isolated production build and `git diff --check` passed. The PostgreSQL client deprecation and Next.js ESLint plugin detection warnings remain.

**Browser verification.** Chromium passed all 24 combinations of candidate, recruiter and admin at 320, 375, 768 and 1440 px in light and dark themes. Dark cases used reduced motion. The checks covered header fit, hamburger and bell interaction, Escape and focus, category filtering and pagination. Additional mobile checks covered loading, failure recovery, outside dismissal, destination navigation, marking one or all as read, delete confirmation, empty states and the preferences shortcut. The browser used fixture Clerk identities, real notification routes and disposable PostgreSQL and Redis. Temporary verification services and build directories were removed.

## Production improvement roadmap · Day 4 · Dedicated account settings

Candidates, recruiters and admins can open account settings from the Clerk menu. The centre includes General, Security, Privacy, Connected accounts, Notifications, Appearance and Data management. Clerk owns identity and security. Candidate privacy and platform actions reuse the existing permission, publishing, scorecard, linking and ownership workflows. Notification choices are saved as role-specific opt-in preferences for Day 5. Account deletion requests go through private support. [Account settings architecture and endpoints](docs/ARCHITECTURE.md#account-settings)

The additive `20261215010000_account_notification_preferences` migration was deployed first to a disposable database populated at the Day 3 schema. It preserved existing records and defaulted all six flags to false for newly created preference rows. The same migration was then applied to the configured loopback PostgreSQL development database. Counts and fingerprints matched across seven existing tables, and Prisma reported all 14 migrations applied.

**Automated verification.** All 687 tests passed in one full run (16 contracts, 107 web, 265 API and 299 worker). Fourteen new tests cover role eligibility, missing preference rows, parallel writes, failed submission recovery, consent isolation, platform management, shared theme persistence, and export authentication, redaction and throttling. The existing PostgreSQL client deprecation warning appeared during API tests.

**Browser verification.** Chromium checked all seven sections at 320, 375, 768 and 1440 px in light and dark for all three roles (168 section checks). Dark cases used reduced motion. The workflow used fixture Clerk identities with the real Express routes, disposable PostgreSQL and disposable Redis. It exercised the account menu, keyboard navigation, failed-save recovery, unsaved-change protection, notification and theme persistence, consent withdrawal, profile publication and revocation, platform linking and verification challenges, JSON export and a deletion request submitted through support.

**Quality checks.** Typecheck, lint, formatting, the isolated production build and `git diff --check` passed. Prisma found no schema drift. Next.js reported its existing ESLint plugin detection warning. Temporary verification services and build output were removed. Existing development services continued running.

**Clerk configuration.** The configured Clerk development instance currently allows provider-side self-service deletion. The DevRank settings UI hides the deletion control. Disable self-service deletion in Clerk before releasing the support-only deletion flow. Provider-enabled smoke requests to settings and the existing candidate dashboard timed out. Password, MFA and session changes require provider-backed verification with signed-in Clerk test identities.

<details>
<summary>Changed files</summary>

- `apps/api/prisma/` — `schema.prisma` and `migrations/20261215010000_account_notification_preferences/migration.sql`
- `apps/api/src/` — `index.ts`, `routes/accountSettings.ts`, `services/personalData.ts`, `services/professionalProfiles.ts`, `middleware/errorHandler.ts` and `middleware/recruiterRateLimit.ts`
- `apps/api/test/accountSettings.test.ts`
- `packages/contracts/src/` — `accountSettings.ts` and `index.ts`
- `apps/web/app/(workspace)/settings/[[...section]]/` — `page.tsx`, `loading.tsx`, `actions.ts`, `SettingsFrame.tsx`, `SettingsCard.tsx`, `SettingsLoadError.tsx`, `Identity.tsx`, `PrivacyAndPlatforms.tsx`, `Preferences.tsx`, `DataManagement.tsx` and `Settings.test.tsx`
- `apps/web/app/(workspace)/settings/export/` — `route.ts` and `route.test.ts`
- `apps/web/app/(workspace)/candidate/` — `dashboard/ShareControls.tsx`, `onboarding/ConsentControls.tsx`, `onboarding/PlatformSteps.tsx`, `onboarding/Wizard.tsx` and `profile/actions.ts`
- `apps/web/app/contact/` — `Form.tsx` and `page.tsx`
- `apps/web/components/` — `nav/AccountMenu.tsx`, `nav/PublicNav.tsx`, `nav/WorkspaceHeader.tsx` and `ui/Icon.tsx`
- `apps/web/` — `lib/account-settings.ts`, `app/globals.css`, `middleware.ts` and `next.config.ts`
- `PROGRESS.md`, `README.md` and `docs/ARCHITECTURE.md`

</details>

## Production improvement roadmap · Day 3 · Professional candidate profile UI

The candidate workspace now has a professional header with the existing Clerk avatar and verified platform connections. Candidates can edit their headline, location, availability, open-to-work status, biography, skills, education, employment, internships, projects and links. Inline editors use the shared validation contracts, keep drafts after a failed request, and reuse the global loading, toast, confirmation and unsaved-change controls. Project display order comes from the API. The completeness card shows the backend percentage and links to recommended sections. Education or a project satisfies the background recommendation without requiring work experience.

Profiles start private. The editor previews the exact public fields from the Day 2 API, asks for explicit publication consent, and lets candidates copy, share or disable their link. The anonymous page at `/profiles/:publicId` uses the same presentation. It forwards no session to the API and uses no-store, no-referrer and search engine exclusion. Revoked and invalid links show one unavailable state. Republish creates a fresh link. Publication remains independent of recruiter discovery and scorecard sharing. The owner endpoint now omits legacy portfolio URLs that fail professional-link validation, including credential-bearing URLs. The stored onboarding value is preserved. [Web and API architecture](docs/ARCHITECTURE.md#professional-profile-web-routes)

**Automated verification.** The full suite passed once with 673 tests (16 contracts, 100 web, 258 API and 299 worker). Twelve new web tests cover editing, normalized duplicate skills, education and internships, project input, completeness, draft retention, submission locking, explicit consent, preview, revocation and public data protection. An existing API test now checks legacy portfolio handling on the owner response. The API suite emitted the existing PostgreSQL client deprecation warning.

**Browser verification.** Chromium passed both pages at 320, 375, 768 and 1440 px in light and dark themes (16 page, viewport and theme combinations). Dark cases used reduced motion. Checks covered horizontal overflow, mobile navigation, preview dismissal and focus, failed-save recovery, record edits, project ordering, publication, clipboard sharing, public headers, anonymous access, browser back after revocation and republication. The browser used a fixture Clerk identity with real profile APIs and disposable PostgreSQL and Redis. Anonymous HTML omitted the fixture's private identifiers, email, avatar, verification token and evaluation URL, and public links omitted query strings and fragments. An already open page or a saved copy can still contain previously delivered content.

**Quality checks.** Typecheck, lint, formatting, the isolated production build and `git diff --check` passed. Next.js reported its ESLint plugin detection warning and a webpack cache advisory. Temporary verification services and build output were removed. Existing development services stayed running.

## Production improvement roadmap · Day 2 · Professional candidate profile backend

Candidates can update professional details, skills, education, employment and internships, and featured projects through owner-scoped APIs. The professional profile reuses existing biography, location, portfolio, Clerk identity, and linked GitHub data. Completeness reports seven equally weighted sections and lets education or a project satisfy the background section. Candidate-entered skills and projects carry self-reported provenance and stay outside evaluation and scoring.

Profiles are private by default. Candidates can preview the allowlisted public representation, publish with explicit consent, and withdraw access. Republishing issues a new opaque link. Professional visibility has its own consent state and leaves recruiter discovery, contact sharing, and scorecard sharing independent. [Professional profile API](docs/ARCHITECTURE.md#professional-profile-api)

The additive migration was deployed first to a disposable PostgreSQL database seeded at the previous schema version. The migration preserved the fixture data and defaulted the existing profile to private. It was then applied to the configured loopback PostgreSQL development service. Row counts and data fingerprints matched across seven existing tables, all seven existing candidate profiles defaulted to private, and Prisma reported the schema up to date with no differences.

**Automated verification.** The full suite passed once with 661 tests (16 contracts, 88 web, 258 API, and 299 worker). The 33 new tests cover record management, validation, concurrent limits, authorization, completeness, publication, revocation, privacy, legacy compatibility, and migration safety. Typecheck, lint, formatting, the isolated production build, and `git diff --check` passed. The test runner reported a PostgreSQL client deprecation warning and Next.js reported its ESLint plugin detection warning. The disposable database, Redis instance, and build workspace were removed after verification. Existing development services continued running.

The owner API exposes the Clerk avatar from the existing identity lookup. Anonymous responses include verified linked GitHub references and the display name. Day 3 owns the profile editor, publication controls, and public profile page.

## Production improvement roadmap · Day 1 · Global UX components and feedback

Candidate, recruiter, admin and support actions now use session-only toast feedback. Identical notices coalesce, delayed loading feedback clears on completion, and transient notices pause while focused or hovered. Forms retain inline errors and manual clipboard fallback instructions.

Native confirmation dialogs describe the consequences of unlinking a platform, deleting a PDF, revoking consent, replacing or revoking a scorecard link, closing a listing, reviewing applications, reissuing invitations and updating ticket settings. Listing closure preserves pipeline history. Dialogs support cancellation, pending-state submission locks and retry after errors.

Shared tooltips explain scores, evidence provenance, verification, unavailable evaluation submission and the theme control. Status badges combine text and icons with the existing theme colours. Buttons use the existing size scale, focus outline, pressed feedback and reduced-motion support. Support adds a message counter, ticket-list recovery link and an empty state.

Profile and setup editors, job listings, recruiter declarations, support requests and ticket forms check current values before warning on navigation. The guard uses Next Link’s `onNavigate`, browser `beforeunload`, and cancellable history traversals where supported. The recruiter application retains its per-account session draft. Successfully autosaved values and reverted edits can be left without a warning.

**Automated verification.** All 628 tests passed (16 contracts, 88 web, 225 API and 299 worker). Four new web tests cover toast deduplication and timers, confirmation cancellation and retry, form snapshots during a save, and tooltip interaction. Existing workflow tests now confirm destructive actions and distinguish autosaved recruiter fields from unsaved declarations. Two earlier runs of the existing BullMQ stalled-job test reported `worker_error` instead of `stalled`. The final full-suite run passed using a fresh disposable database and Redis namespace.

Repository typecheck, lint, formatting, production build and `git diff --check` passed. A clean production build in a separate workspace copy succeeded after the temporary browser fixture was removed to free disk quota. Next reported its ESLint plugin detection warning. Verification used disposable PostgreSQL and Redis, and the temporary services were stopped.

**Browser verification.** Chromium exercised the candidate setup wizard, recruiter job editor and admin review controls at 320, 375, 768 and 1440 px in both themes (24 combinations). Checks covered horizontal overflow, theme tooltips, mobile navigation, cancellation, focus restoration, unsaved-field and link navigation guards, and clipboard notifications. The dark-theme run used reduced motion. The 1440 px dark cases passed on a separate rerun after one fixture page timed out waiting for theme initialization. A separate ticket-reply fixture exercised pending feedback, a failed request, native reload protection and a successful retry. Role screens used fixture identities and account controls. Ticket mutations used a fixture server action.

<details>
<summary>Changed frontend files</summary>

Paths below are relative to `apps/web`.

- `app/(workspace)/become-a-recruiter/` — `ApplicationForm.test.tsx`, `ApplicationForm.tsx`, `page.tsx`
- `app/(workspace)/candidate/dashboard/` — `Dashboard.test.tsx`, `ReportExport.tsx`, `ScoreSummary.tsx`, `ShareControls.tsx`
- `app/(workspace)/candidate/onboarding/` — `Evaluation.tsx`, `PlatformSteps.tsx`, `Wizard.test.tsx`, `Wizard.tsx`
- `app/(workspace)/recruiter/dashboard/` — `Jobs.tsx`, `WorkspaceFrame.tsx`, `ui.tsx`
- `app/(workspace)/workspace/` — `InvitationToken.tsx`
- `app/(workspace)/workspace/applications/[id]/` — `ReviewForm.tsx`, `page.tsx`
- `app/(workspace)/workspace/applications/` — `page.tsx`
- `app/contact/` — `Form.tsx`, `TicketForm.tsx`, `Tickets.tsx`, `page.tsx`
- `app/` — `globals.css`, `layout.tsx`
- `components/` — `EvidenceTrust.tsx`
- `components/nav/` — `AdminMenu.tsx`, `Brand.tsx`, `CandidateNav.tsx`, `GuardedLink.tsx`, `PublicFooter.tsx`, `PublicNav.tsx`, `PublicNavLinks.tsx`, `ThemeToggle.tsx`, `WorkspaceNav.tsx`
- `components/ui/` — `Button.tsx`, `ConfirmAction.tsx`, `Feedback.test.tsx`, `Icon.tsx`, `StatusBadge.tsx`, `Toast.tsx`, `Tooltip.tsx`
- `lib/` — `unsaved.ts`, `use-operation.ts`

</details>

## Candidate dashboard account recovery · December 13, 2026

The candidate layout and dashboard call `requireRole("candidate")`. Next.js can stream the initial page with HTTP 200 while `getAccount` obtains the Clerk session token and `fetchMe` sends it to Express at `GET /api/v1/auth/me`. After Clerk verification, auth middleware looks up the Clerk subject and its candidate and recruiter profiles through Prisma. During the outage this first lookup failed before account initialization, role checking or response serialization. The API returned its generic 500 envelope, which `requestApi` converted to the account-loading error seen by the page boundary.

The running API returned 503 from `/ready`. No process was listening on the configured PostgreSQL port 55432, and the DevRank Compose containers were absent. The historical API request had no retained exception log. A direct account-shaped query against the configured database raised `PrismaClientKnownRequestError P1001` with “Can't reach database server at 127.0.0.1:55432”. A separate route probe using an existing candidate record, a local identity resolver and an unreachable PostgreSQL port reproduced the 500 and captured P1001 in the middleware lookup.

Starting PostgreSQL and Redis with `docker compose up -d --wait postgres redis` reattached the existing named volumes. PostgreSQL logged that it skipped initialization. API readiness returned 200. All 12 migrations, including recruiter applications and support, were already applied. The Prisma schema diff was empty. Neither feature participates in the failing account query.

The API now maps P1001 to HTTP 503 with a fixed retry message and a request ID. Server logs record the request ID and Prisma code without the exception text. An endpoint regression test checks both the response and log. The isolated outage probe returned 503 after the change.

Read-only route checks returned 200 and completed onboarding for all six candidates, both recruiters and both admins. The role middleware admitted each account to its own role and returned 403 for the other two. Fingerprints matched before and after for accounts, profiles, linked platforms, consent grants, runs, scores, snapshots, recruiter applications and invitations. These checks supplied stored identities at the Clerk resolver boundary. The running API returned 401 for missing and invalid tokens. A sign-in or dashboard refresh in the affected browser was not independently observed.

All 624 tests passed against isolated test stores (16 contract, 84 web, 225 API and 299 worker). Repository typecheck, lint, formatting, production build and whitespace checks passed. The production build used a separate workspace copy to protect the running Next.js development server.

## Mobile workspace navigation · December 13, 2026

Below 1024 px, Candidate, Recruiter and Admin headers expose a three-line menu alongside the DevRank brand, theme toggle and account control. Candidate and Recruiter menus reuse their desktop links and active states. Recruiter links retain the selected job and blind-review parameters. The Admin menu includes the workspace, recruiter applications, support tickets and existing public destinations.

Chromium checked each role at 320, 375, 425, 768 and 1280 px using rendered workspace components and production CSS with fixture routing and account controls. Checks covered header fit, visible controls, desktop navigation, active links, keyboard focus, Escape, outside clicks, link selection, light and dark themes, and reduced motion. All 84 web tests, repository typecheck, lint, format check and production build passed.

## Navigation loading and page transitions · December 13, 2026

**Recruiter sign-in.** The development server and the earlier verification build shared `apps/web/.next`. The production route regex still matched the sign-in catch-all, but the rewritten server page manifest listed only Home, Methodology and Contact. Inserting that manifest into a disposable copy of a working production build reproduced the CTA’s HTTP 307 followed by a sign-in 404. The complete manifest served sign-in and its catch-all subpaths with HTTP 200, including with Clerk unconfigured. Future concurrent dev and production checks should use separate build directories.

With Clerk configured and the server bound to the same `localhost` hostname used by the browser, throttled Chromium followed the recruiter CTA to the live sign-in form. The progress bar cleared. The same-origin `redirect_url` pointed to `/become-a-recruiter` on both the sign-in form and the sign-up form reached from it. An earlier probe using a numeric loopback bind encountered a middleware self-proxy error. Completing authentication and observing the final redirect still require a manual Clerk sign-in. The existing `/workspace` fallback, developer onboarding and recruiter application flows needed no code changes.

**Shared scorecards.** Throttled Chromium exercised direct document loads and client navigation with a read-only fixture API. Holding the response exposed the skeleton and green indicator. Success displayed the score. A missing scorecard or malformed token displayed “Scorecard unavailable,” and the malformed token generated no backend lookup. HTTP 503, denied access and a disconnected backend displayed the temporary-unavailability alert. Error text remained visible and progress cleared. Navigating away during loading kept the new page active after the old response arrived. Aborting the browser’s route request recovered via a document load and subsequent navigation. Cold streamed error documents had already sent HTTP 200 when the error view appeared.

The public requests carried no bearer token. Synthetic private fields and internal error text were absent from the checked HTML and route responses. Scorecard responses carried no-store, no-referrer and noindex directives. The API integration suite also exercised consent, expiry, ownership and revocation on disposable data.

**Navigation coverage.** On cold public navbar clicks with 650 ms emulated latency, the first visible progress frame appeared after 11 ms on desktop and 10 ms on mobile. Checks covered active links, back and forward, overlapping clicks, same-page and fragment links, external and new-tab navigation, and recovery after an aborted request. A separate read-only fixture exercised the developer dashboard, profile and evaluation setup, recruiter discovery filters and pipeline tabs, admin application filters, Contact, and support ticket lists, filters and details. Each role ran at 1280 px in light mode and 390 px in dark mode with reduced motion. Desktop entry animations ran, mobile reduced-motion transitions omitted them, and progress settled after navigation. The configured application separately redirected signed-out visitors away from each protected workspace and ticket route. Signed-in workspace rendering used synthetic identities.

**Quality checks.** All 623 automated tests passed (16 contracts, 84 web, 224 API and 299 worker) with disposable PostgreSQL and Redis. Repository typecheck, lint, format check, the production build and `git diff --check` passed. Verification used isolated build output and left the existing development services running.

## Recruiter application page recovery · December 12, 2026

The authenticated `GET /api/v1/recruiter-applications/me` lookup returned HTTP 500 with `INTERNAL_ERROR` (“An unexpected error occurred”). The API was ready at the configured `http://localhost:4000`. Its terminal had no retained per-request access log. PostgreSQL logged the missing `public.RecruiterApplication` relation, and Prisma listed the recruiter migration as pending. A read-only probe using the real route, a synthetic authenticated subject and the configured local database reproduced the failure. Applying the existing `20261212000000_recruiter_applications` migration locally restored HTTP 200 with a null application for that subject. Other deployments need the same migration before serving this feature.

A fresh Chromium context followed the Clerk handshake to sign-in with the application return URL. The page also preserves this destination if either API lookup returns 401. Other API failures show a sanitized alert and withhold the forms until application status can be loaded. Page tests covered bearer forwarding, candidates, pending applicants, admins, approved recruiters, expired sessions, denied access, backend errors and an unavailable API. Signed-in page tests used synthetic sessions. The recruiter workflow, authentication and invitation API tests ran against a disposable PostgreSQL database.

Typecheck, lint, all 70 web tests, 45 relevant API tests, the production build and `git diff --check` passed.

## Developer onboarding and recruiter applications · December 12, 2026

Sign-in routes new developers into evaluation setup. The public **Become a Recruiter** page handles applications, status and invitation acceptance. Admins use **Workspace → Recruiter Applications** to filter submissions, inspect the applicant’s declarations, record a decision and copy a private invitation. This supersedes the direct invitation form described in the December 11 entry.

Migration `20261212000000_recruiter_applications` adds application records, an optional invitation link and database uniqueness constraints. Previously issued invitations retain their verified-email redemption path. Approval alone leaves the applicant’s role intact. Token acceptance changes the single role inside a transaction and preserves candidate profile, score, snapshot and pipeline references. The scoring engine and rule seeds were outside this change.

Typecheck, lint, format check, the production build and `git diff --check` passed. All 598 automated tests passed on the final run using disposable PostgreSQL and Redis services. An earlier run encountered a timing-sensitive worker stalled-job assertion. The complete rerun passed without worker changes. A populated migration rehearsal compared the before-and-after account, profile, job, pipeline and legacy invitation records.

Chromium verified public navigation at 320, 375, 768 and 1440 pixels and the production sign-in redirect with the application return URL. A separate local browser fixture exercised developer onboarding, draft restoration, mobile submission, desktop admin approval, token acceptance and recruiter workspace access. Authenticated browser checks used synthetic identities and the real workflow API. Live Clerk credential entry, email delivery and production migration were outside verification. All test writes used disposable data.

## Admin recruiter invitations · December 11, 2026

The admin workspace previously displayed an API-access notice. Sign in with an admin account, open **Workspace** (`/workspace`), and use **Invite a recruiter**. Enter the recruiter's verified sign-in email, company name and expiry in days (1–90, default 7). Select **Create invitation**, then **Copy token** to share it privately. The result shows the recipient and expiry, masks the token until revealed, and clears it from the form on dismissal.

The form submits through the existing authenticated `POST /api/v1/admin/invitations` endpoint. The API continues to authorize the admin, generate the token, calculate expiry and write the invitation and audit entry in one transaction.

Typecheck, lint, all 593 tests, the production build and `git diff --check` passed. Seven new cases cover form access, explicit creation, token handling and denied API submissions. Invitation tests used disposable services and synthetic accounts. The presentation account and live invitations were untouched.

## Responsive UI fixes · December 11, 2026

Chromium reproduced split Grant and Revoke labels at 768px and 1440px. At 768px, some consent controls shrank to about 51px wide and grew from 32px to 50px tall. Four setup step labels wrapped at 320px. The configured Clerk forms also had 40px of inner padding on each side at that width, clipping the email placeholder and splitting the footer link.

| File | Change |
| --- | --- |
| `apps/web/components/ui/Button.tsx` | Keep labels on one line, prevent flex shrink, and give compact actions consistent horizontal padding. |
| `apps/web/app/(workspace)/candidate/onboarding/Wizard.tsx` | Give all six permission rows an 88px action, a flexible description, and a title/badge group. Keep the 1px row dividers. Below 640px the action sits beneath the description. The step index adapts its column count and uses the existing step counter on narrow phones. |
| `apps/web/app/globals.css` | Keep action links and navigation labels on one line. Reclaim space inside mobile sign-in and sign-up forms and keep the footer link together. |

Chromium checked 28 fixture-backed views and states at 320, 375, 768, 1024 and 1440px in both themes. Coverage included the landing page, authentication fallback, account-role selection and the recruiter invitation field, all eight candidate setup steps, a manual-stats dialog, candidate profile and dashboard, history, score breakdown, evidence drawer, job management, discovery, dossier, comparison, pipeline and entry editor, calibration, methodology and public scorecards. Browser checks measured document overflow and button text wrapping across the page, including content below the fold. The permission checks also measured alignment and dividers across all six rows and toggled a permission in both directions. Four 320px cases were rerun successfully after the development fixture server reloaded during the initial pass.

| Viewport | Permissions in light mode | Permissions in dark mode |
| --- | --- | --- |
| 320px | [Light](docs/screenshots/layout-fixes/permissions-light-320.png) | [Dark](docs/screenshots/layout-fixes/permissions-dark-320.png) |
| 375px | [Light](docs/screenshots/layout-fixes/permissions-light-375.png) | [Dark](docs/screenshots/layout-fixes/permissions-dark-375.png) |
| 768px | [Light](docs/screenshots/layout-fixes/permissions-light-768.png) | [Dark](docs/screenshots/layout-fixes/permissions-dark-768.png) |
| 1024px | [Light](docs/screenshots/layout-fixes/permissions-light-1024.png) | [Dark](docs/screenshots/layout-fixes/permissions-dark-1024.png) |
| 1440px | [Light](docs/screenshots/layout-fixes/permissions-light-1440.png) | [Dark](docs/screenshots/layout-fixes/permissions-dark-1440.png) |

The full onboarding layout is captured at [320px](docs/screenshots/layout-fixes/onboarding-dark-320.png) and [1440px](docs/screenshots/layout-fixes/onboarding-light-1440.png). Protected views and the public scorecard used synthetic records in a separate loopback frontend.

The configured Clerk sign-in and sign-up forms also passed the same ten viewport/theme combinations in the local production build. The 320px email field now shows its full placeholder, and both footer links fit on one line. Verification stopped before credential submission. [Mobile sign-in](docs/screenshots/layout-fixes/sign-in-dark-320.png) · [Mobile sign-up](docs/screenshots/layout-fixes/sign-up-dark-320.png)

Typecheck, ESLint, Prettier, the full automated suite, the production build and `git diff --check` passed. The suite ran 586 tests across 32 files with disposable PostgreSQL and Redis instances.

## Enterprise dashboard refinement · December 11, 2026

DevRank’s candidate and recruiter workspaces now have a full-height navigation surface, a divided header and a neutral canvas. Shared panels use visible 1px outlines, 8px corners and divided section headings in both themes. Tables have ruled columns, separated rows and hover feedback. The pipeline table uses the full workspace until a reviewer opens an entry.

The candidate dashboard and public scorecard use a score ring for the returned Developer Score and a separate meter for Data Trust. The candidate can expand the readiness rationale and observation sources, and inspect platform, repository and deployment evidence in separate drawer panels. Recruiter discovery and comparison show the returned scores with compact bars. Missing values retain their unavailable treatment.

The landing page includes a role selector that visualizes the default weights from shared role metadata. Authentication groups the introduction and provider controls in one panel. Evaluation setup pairs its step index with the active form. Methodology has a bordered contents panel and a ruled role-weight table.

### Visual verification

Matched Chromium captures cover 13 views at 1440px in light mode and 390px in dark mode. The workspace and public report captures used existing test fixtures in a separate loopback frontend. The authentication captures include the unconfigured state and configured Clerk sign-in and sign-up forms. The final configured forms were captured from the production build on localhost without submitting credentials. The screenshots include the open evidence drawer and the result of selecting two candidates and running a comparison.

| View | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | --- | --- | --- | --- |
| Landing | [Light](docs/screenshots/enterprise/before/landing-light-1440.png) | [Light](docs/screenshots/enterprise/after/landing-light-1440.png) | [Dark](docs/screenshots/enterprise/before/landing-dark-390.png) | [Dark](docs/screenshots/enterprise/after/landing-dark-390.png) |
| Authentication | [Light](docs/screenshots/enterprise/before/authentication-light-1440.png) | [Light](docs/screenshots/enterprise/after/authentication-light-1440.png) | [Dark](docs/screenshots/enterprise/before/authentication-dark-390.png) | [Dark](docs/screenshots/enterprise/after/authentication-dark-390.png) |
| Clerk sign-in | [Light](docs/screenshots/enterprise/before/sign-in-light-1440.png) | [Light](docs/screenshots/enterprise/after/sign-in-light-1440.png) | [Dark](docs/screenshots/enterprise/before/sign-in-dark-390.png) | [Dark](docs/screenshots/enterprise/after/sign-in-dark-390.png) |
| Clerk sign-up | [Light](docs/screenshots/enterprise/before/sign-up-light-1440.png) | [Light](docs/screenshots/enterprise/after/sign-up-light-1440.png) | [Dark](docs/screenshots/enterprise/before/sign-up-dark-390.png) | [Dark](docs/screenshots/enterprise/after/sign-up-dark-390.png) |
| Methodology | [Light](docs/screenshots/enterprise/before/methodology-light-1440.png) | [Light](docs/screenshots/enterprise/after/methodology-light-1440.png) | [Dark](docs/screenshots/enterprise/before/methodology-dark-390.png) | [Dark](docs/screenshots/enterprise/after/methodology-dark-390.png) |
| Evaluation setup | [Light](docs/screenshots/enterprise/before/onboarding-light-1440.png) | [Light](docs/screenshots/enterprise/after/onboarding-light-1440.png) | [Dark](docs/screenshots/enterprise/before/onboarding-dark-390.png) | [Dark](docs/screenshots/enterprise/after/onboarding-dark-390.png) |
| Candidate dashboard | [Light](docs/screenshots/enterprise/before/candidate-light-1440.png) | [Light](docs/screenshots/enterprise/after/candidate-light-1440.png) | [Dark](docs/screenshots/enterprise/before/candidate-dark-390.png) | [Dark](docs/screenshots/enterprise/after/candidate-dark-390.png) |
| Evidence drawer | [Light](docs/screenshots/enterprise/before/evidence-light-1440.png) | [Light](docs/screenshots/enterprise/after/evidence-light-1440.png) | [Dark](docs/screenshots/enterprise/before/evidence-dark-390.png) | [Dark](docs/screenshots/enterprise/after/evidence-dark-390.png) |
| Job listings | [Light](docs/screenshots/enterprise/before/jobs-light-1440.png) | [Light](docs/screenshots/enterprise/after/jobs-light-1440.png) | [Dark](docs/screenshots/enterprise/before/jobs-dark-390.png) | [Dark](docs/screenshots/enterprise/after/jobs-dark-390.png) |
| Discovery | [Light](docs/screenshots/enterprise/before/discovery-light-1440.png) | [Light](docs/screenshots/enterprise/after/discovery-light-1440.png) | [Dark](docs/screenshots/enterprise/before/discovery-dark-390.png) | [Dark](docs/screenshots/enterprise/after/discovery-dark-390.png) |
| Comparison | [Light](docs/screenshots/enterprise/before/comparison-light-1440.png) | [Light](docs/screenshots/enterprise/after/comparison-light-1440.png) | [Dark](docs/screenshots/enterprise/before/comparison-dark-390.png) | [Dark](docs/screenshots/enterprise/after/comparison-dark-390.png) |
| Interview pipeline | [Light](docs/screenshots/enterprise/before/pipeline-light-1440.png) | [Light](docs/screenshots/enterprise/after/pipeline-light-1440.png) | [Dark](docs/screenshots/enterprise/before/pipeline-dark-390.png) | [Dark](docs/screenshots/enterprise/after/pipeline-dark-390.png) |
| Public scorecard | [Light](docs/screenshots/enterprise/before/scorecard-light-1440.png) | [Light](docs/screenshots/enterprise/after/scorecard-light-1440.png) | [Dark](docs/screenshots/enterprise/before/scorecard-dark-390.png) | [Dark](docs/screenshots/enterprise/after/scorecard-dark-390.png) |

Additional browser checks covered light and dark desktop and phone layouts, plus tablet layouts at 820px. At 320px the landing page, setup, candidate dashboard and discovery kept horizontal scrolling inside the table region. Computed-style checks confirmed solid 1px panel borders. Browser interactions covered the four role models, the Data Trust disclosure, opening and dismissing the evidence drawer, and candidate selection and comparison.

### Quality checks

Type checking, ESLint, Prettier, the complete test suite, scoring validation, the production build and `git diff --check` passed. The suite ran 586 tests across 32 files using disposable PostgreSQL and Redis instances. Next.js emitted its existing ESLint plugin configuration notice.

## Premium UI/UX redesign · December 11, 2026

The frontend now uses a shared indigo and slate visual system in light and dark modes. The public site explains the evidence-to-review workflow with product copy and role descriptions from the existing contracts. Signed-in views use a desktop sidebar and a responsive navigation row, with compact page headings, cards, filters, tables and controls.

| Area | Changed files |
| --- | --- |
| Design system | `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/components/ui/` and `apps/web/components/nav/` |
| Public and authentication | `apps/web/app/page.tsx`, `apps/web/app/methodology/page.tsx`, `apps/web/app/scorecards/[token]/`, `apps/web/app/not-found.tsx` and `apps/web/components/AuthScreen.tsx` |
| Candidate workspace | Candidate layout, profile, dashboard, score summary, history, report export, evidence drawer, sharing controls, onboarding wizard, platform forms and progress screens under `apps/web/app/(workspace)/candidate/` |
| Recruiter workspace | Recruiter layout, workspace navigation, shared controls, job editor, discovery, dossier, comparison, pipeline, entry editor and calibration under `apps/web/app/(workspace)/recruiter/` |
| Account setup and fallback states | Role form and page, workspace access, route loading views and `apps/web/app/error.tsx` |

Developer Score and Data Trust use separate meter treatments. The report surfaces readiness, compatible history, component contributions, evidence provenance, and advisory recommendations. Candidate setup retains each saved step and consent control. Recruiter comparison and review use horizontally scrollable table regions on narrow screens. Calibration shows positive and negative correlations around zero using the returned cohort values.

The redesign uses the existing Next.js, React, Tailwind, and Clerk stack and retains the existing scoring, API contracts, data models, authentication, consent, ownership verification, and recruiter permissions. Assessment and candidate values come from the application API. Fixture data was used exclusively in the local visual review harness.

### Browser verification

Chromium exercised 35 page or state views at 1440, 820, and 390 pixels in both themes. The matrix covered the landing page, methodology, both authentication fallback screens, account role selection, workspace access, candidate profile, assessment reports and history, all eight setup steps, recruiter jobs, discovery, dossier, pipeline and calibration, and valid, missing, and temporarily unavailable public scorecards. It also covered loading and error UI. Protected content used a separate loopback copy with fixture sessions and contract-shaped API responses.

The production build also rendered the configured Clerk sign-in and sign-up forms, the landing page, the methodology page, and the three public scorecard states across the same viewport and theme matrix. Public scorecard responses came from the loopback fixture API. Live signed-in candidate and recruiter actions, external ownership checks, worker jobs, and OpenAI generation were outside the browser run. The existing integration tests exercised the underlying application workflows.

Browser interactions covered theme persistence, keyboard skip navigation, the role invitation field, evidence drawer disclosure and Escape with focus restoration, the manual stats dialog, and candidate selection and comparison. A 320 px pass checked eight representative routes and keyboard scrolling in the discovery table. The review fixed a narrow header overflow and stopped table headers and badges from wrapping mid-word.

### Automated verification

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed across all workspaces |
| `npm run lint` | Passed |
| `npm run format:check` | Passed |
| `npm test` | 586 passed across 32 files using a disposable migrated PostgreSQL database and isolated Redis database |
| `npm run build` | Passed across all workspaces. Next.js emitted its ESLint plugin configuration notice. |
| `git diff --check` | Passed |

## A1 · Trust and Provenance Labels

- The candidate dashboard, evidence drawer, recruiter discovery results, and candidate detail use the same **Verified**, **Fetched**, **Self-reported**, **Stale**, and **Unavailable** labels. Verified account ownership reflects the selected assessment. Deployment verification reflects reachability at the time of the check.
- Candidate report and recruiter API responses add evidence metadata compatible with older payloads. Discovery and pipeline CSVs append separate provenance, freshness, availability, account ownership, and deployment reachability columns. Pipeline CSVs use the assessment pinned when the candidate was shortlisted.
- A1 introduced presentation-only freshness labels based on collection cache lifetimes and original observation timestamps. A2 replaces that policy with evidence-specific thresholds.
- Added coverage for serialization, label accuracy, UI rendering, CSV escaping and export columns, pinned pipeline assessments, and legacy payloads.
- Verification rerun on December 7, 2026 passed typecheck, lint, format check, the production build, and `git diff --check`. All four focused A1 tests passed. An in-process run with mocked Prisma verified recruiter discovery and detail provenance, both CSV handlers, and the response for a legacy snapshot.
- A subsequent local rerun on December 7, 2026 passed all 508 tests with PostgreSQL and Redis, including the database, queue, and HTTP integration suites.

## A2 · Stale Data Warnings

| Evidence | Warn after | Rationale |
| --- | --- | --- |
| GitHub profile observations | 30 days | A monthly check keeps activity and public repository totals reasonably current. |
| Codeforces observations | 14 days | Contest ratings can change several times within a month. |
| LeetCode observations | 30 days | Cumulative practice totals are useful on a monthly cadence. |
| GitHub repository scans | 90 days | Commit-pinned findings stay inspectable while the active branch evolves. |
| Observed deployment reachability or HTTP failure | 7 days | A release or hosting change can quickly change whether an endpoint responds. |

- The API computes age in elapsed 24-hour days at read time from the assessment's stored platform fetch, repository scan, and deployment check timestamps. An observation becomes stale once its age exceeds the threshold. Redis cache TTLs continue to govern cache reuse.
- Candidate reports, evidence drawers, recruiter discovery, and candidate detail show threshold-specific warnings with the A1 labels. Report and recruiter contracts carry optional warning metadata. The existing CSV freshness column follows the new policy. Warnings are advisory. Scoring, readiness, Data Trust Score, consent, and access controls retain their existing behavior.
- Missing, invalid, or future timestamps, unavailable observations, and manual inputs have unknown freshness. Manual snapshots record when inputs were copied into a run, so their age cannot establish when the stats were measured. Legacy evidence without a corresponding observation or supported policy has unknown freshness. Warnings update on the next request.
- Local verification passed typecheck, lint, format check, the production build, and `git diff --check`. All 513 tests passed with PostgreSQL and Redis. Coverage includes threshold boundaries, disabled and short cache TTLs, timestamp gaps, serialization, warning rendering in all four views, and recruiter access after consent revocation.

## A3 · Candidate Score Explainability

- The candidate report explains what each component measures, shows its stored raw score, role weight, effective weight, and weighted points, and highlights up to two positive contributions by weighted points. It distinguishes observed zero, partial evidence, missing evidence, and unavailable observations.
- Missing required components reserve their weight and block Ready. Missing optional components free weight for observed components. Platform and repository shortfalls explain why an overall score can be withheld. Readiness uses the selected snapshot’s classification and available cutoffs.
- Data Trust shows the stored source counts when available, including the contribution of observed deployment failures. Its explanation links to the existing provenance and stale-data warnings and describes the limits of the ratio.
- New snapshots persist the Ready and Trainable cutoffs. Older snapshots use the Ready cutoff and trust counts when those were recorded, with general explanations for unavailable details. Scoring, readiness, consent, and access behavior are preserved.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 520 tests passed with local PostgreSQL and Redis. Added coverage for stored explanation accuracy, historical snapshots, missing evidence, weighted ranking, UI rendering, and candidate-only access. The production build emitted a Next.js ESLint plugin detection warning.

## A4 · Recruiter Why This Candidate Summary

- Discovery results show up to two positive component contributions from the stored role snapshot, ordered by weighted points with component keys as tie-breakers. The summary highlights missing or unavailable observations, partial coverage, observed zero scores, low assessment confidence, and stored platform and repository shortfalls.
- Job views show matching skills from assessment-linked, commit-pinned repository signals and flag unconfirmed requirements. Readiness, Data Trust Score, account ownership, provenance, and stale-evidence warnings use the existing discovery fields. Candidate consent, job ownership, blind review, ranking, and scoring are preserved.
- Skill overlap uses case-insensitive exact matches against supported repository signals. Legacy snapshots can carry fewer coverage details, and stale warnings reflect the assessment's recorded observations.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 521 tests passed with PostgreSQL and Redis. Coverage includes API serialization, deterministic strength selection, job ownership, blind review, consent revocation, and UI rendering. The production build emitted the existing Next.js ESLint plugin detection warning.

## A5 · Candidate Score History

- The candidate dashboard shows stored Developer Scores, readiness labels, and UTC evaluation timestamps for each role. Candidates can open a past assessment and expand compatible rows to see how the overall score, raw component scores, and weighted points changed from that evaluation to the selected one.
- The trend plots comparable scores in evaluation order on a fixed 0–100 scale. It appears when at least two scores can be compared. Incompatible and insufficient-data snapshots remain visible, including legacy assessments with missing version metadata.
- Candidate reports use the worker's shared comparator to validate persisted snapshots and calculate differences. Comparisons require matching scoring and rule versions, rule hashes when recorded, and component keys, base weights, and required flags. Historical scores and evidence are read in place. Owner access, consent, public sharing, and deterministic scoring follow the existing paths.
- The list and trend cover up to 20 assessments per role through the selected snapshot. The existing score breakdown can link to an older compatible snapshot referenced by the selected assessment.
- All 525 tests passed with PostgreSQL and Redis. Coverage includes report serialization, role and scoring configuration compatibility, score and component changes, withheld scores, scoped history, historical selection, and dashboard rendering.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. The build emitted the existing Next.js ESLint plugin detection warning.

## A6 · Platform Linking and Verification Error Messages

- Link errors explain valid handle formats, show a platform-specific profile URL example when needed, and guide candidates through unsupported platforms, unlinked accounts, and verified-handle conflicts. Relinking the same account remains idempotent. The app identifies already-linked accounts, and a concurrent verified-handle conflict returns the same response as an existing duplicate.
- Verification distinguishes missing, expired, and replaced challenges, missing tokens on public profiles, unavailable profiles, and upstream request failures. The wizard shows how to renew a challenge and retry. Linked coding platforms offer manual stats during both onboarding steps, with self-reported attribution.
- Platform errors use the existing API envelope, status codes, and request IDs, with a stable `error.details.reason` for platform-specific handling. Error responses omit credentials, token values, provider payloads, and database details. Ownership checks, consent, and scoring retain their existing behavior.
- Coverage includes safe link guidance, challenge renewal, duplicate conflicts and the PostgreSQL uniqueness constraint, provider failure and missing-profile responses, and wizard error rendering. Provider responses are simulated locally. A provider that does not return a clear missing-profile response is treated as an upstream failure.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 537 tests passed with local PostgreSQL and Redis (16 contracts, 51 web, 195 API, and 275 worker). The build emitted the existing Next.js ESLint plugin detection warning.

## B1 · Admin Operational Metrics

- `GET /api/v1/admin/metrics` reports collection run counts by status, durable DLQ entries, automatically scheduled retries, admin replays, deterministic feedback and code analysis usage, and recorded external collection failures by platform. The failed run total is `collectionRuns.byStatus.failed`.
- `GET /api/v1/admin/metrics/failed-runs` returns up to 20 failed runs, ordered by completion time with creation time as the fallback. It returns run IDs, timestamps, and allowlisted reason codes. Unknown reasons are `null`. Both endpoints use the existing admin guards, API envelopes, and request IDs, with private, no-store responses.
- Each request reads the newest 5,000 runs created in the previous seven days and sets `window.truncated` if more runs qualify. The metrics query runs with a 2.5-second PostgreSQL statement timeout. The DLQ count uses the configured collection queue and the same durable failed-run criteria as the existing DLQ endpoint. Admin replays count successor runs in the window.
- Retry counts come from persisted scheduling events. Platform counts come from recorded partial-evidence events and use automated snapshots alongside those events to report run coverage. Cached snapshots can establish coverage. Manual-only platforms and LeetCode access-disabled events supply no fetch telemetry. These counts omit individual HTTP attempts, deployment checks, and platform verification requests.
- AI fallback counts describe persisted deterministic outputs, including those generated when a provider is disabled. Those reports do not distinguish disabled providers, cache reuse, and unsuccessful provider calls. Counts with no telemetry are `null`. A numeric zero means the recorded data had no matching events or reports. Legacy and missing metadata can reduce coverage.

Example response data from `GET /api/v1/admin/metrics`:

```json
{
  "window": {
    "from": "2026-11-30T12:00:00.000Z",
    "to": "2026-12-07T12:00:00.000Z",
    "runLimit": 5000,
    "truncated": false
  },
  "collectionRuns": {
    "total": 4,
    "byStatus": {
      "pending": 1,
      "collecting": 0,
      "scanning": 0,
      "scoring": 0,
      "generating_feedback": 0,
      "done": 2,
      "failed": 1
    },
    "deadLettered": 1,
    "retries": {
      "automaticScheduled": 2,
      "runsWithRetryTelemetry": 4,
      "adminReplays": 1
    }
  },
  "aiFallback": {
    "feedback": { "observedReports": 2, "deterministicReports": 1 },
    "codeAnalysis": { "observedReports": 0, "deterministicReports": null }
  },
  "externalFetchFailures": {
    "github": { "observedRuns": 3, "recordedFailures": 2 },
    "leetcode": { "observedRuns": 0, "recordedFailures": null },
    "codeforces": { "observedRuns": 1, "recordedFailures": 0 },
    "codewars": { "observedRuns": 0, "recordedFailures": null },
    "atcoder": { "observedRuns": 0, "recordedFailures": null },
    "gfg": { "observedRuns": 0, "recordedFailures": null },
    "codechef": { "observedRuns": 0, "recordedFailures": null }
  }
}
```

Example response from `GET /api/v1/admin/metrics/failed-runs`:

```json
{
  "success": true,
  "data": {
    "window": {
      "from": "2026-11-30T12:00:00.000Z",
      "to": "2026-12-07T12:00:00.000Z",
      "runLimit": 5000,
      "truncated": false
    },
    "runs": [
      {
        "collectionRunId": "run_example",
        "createdAt": "2026-12-07T10:00:00.000Z",
        "completedAt": "2026-12-07T10:01:00.000Z",
        "reason": "upstream_retry",
        "upstreamReason": "timeout"
      }
    ]
  },
  "requestId": "example-request"
}
```

- Changed `apps/api/src/routes/admin.ts`, `apps/api/src/services/adminMetrics.ts`, and `apps/api/src/services/collection.ts`. Added `apps/api/test/adminMetrics.test.ts`. Updated `packages/contracts/src/admin.ts`, `assessment.ts`, and `scoring.ts` with response schemas and shared metadata definitions, and wired the definitions into `apps/worker/src/collection/state.ts`, `apps/worker/src/scoring/feedback.ts`, and `apps/worker/src/scoring/persistence.ts`.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 543 tests passed with PostgreSQL and Redis (16 contracts, 51 web, 201 API, and 275 worker). The six new B1 tests cover authorization, metric accuracy, response shapes, redaction, and query and response limits. The build emitted the existing Next.js ESLint plugin detection warning.

## B2 · Collection Trigger Abuse Detection

- Candidate triggers count active-run conflicts and cooldown rejections in a fixed window starting at the first rejection. The fifth rejection within 60 seconds applies a five-minute penalty. Requests during the penalty do not extend it. The next rejection after expiry starts a fresh window.
- `COLLECTION_ABUSE_MAX_REJECTIONS` accepts 2–100 rejections. `COLLECTION_ABUSE_WINDOW_MS` and `COLLECTION_ABUSE_PENALTY_MS` each accept 1,000–3,600,000 milliseconds. The existing 15-minute default admission cooldown uses the most recent run start or the reservation time of a terminal run that never started, whichever is later. `forceRefresh` follows the same rules.
- An active run returns HTTP 409 with guidance to check collection status and retry after it finishes. Cooldowns and penalties return HTTP 429 with `Retry-After` and `error.details.retryAt`. When a known cooldown outlasts a penalty, the response uses the later deadline.
- PostgreSQL stores one abuse state row per affected candidate. Eligibility, consent, duplicate checks, rejection counts, penalty events, and reservations use the existing candidate lock. Queue publication follows the commit and the worker can recover pending runs when Redis returns. Scoring continues through the existing worker pipeline.
- Each applied penalty writes one audit event with the candidate and actor IDs, the rejection reason, the count, and the expiry. The admin metric `collectionTriggerAbuse.penaltiesApplied` counts those events in the existing seven-day reporting window. It measures penalties applied, including repeat penalties for the same candidate. It does not measure every rejected request or currently active penalties.
- Enforcement covers authenticated, eligible candidate trigger requests per candidate profile. Invalid requests, missing consent, and admin replays do not count. Admin replays retain their existing consent, active-run, cooldown, and idempotency checks. Candidates may still need to wait for a run or its cooldown after the penalty expires.
- Changed `.env.example`, the Prisma schema and collection-trigger-abuse migration, the API collection configuration and cooldown helper, the collection and abuse services, the HTTP error handler, the admin metrics service and contract, and the worker's cooldown helper call. Updated the collection and admin metrics integration tests.
- The Prisma migration applied successfully. Typecheck, lint, format check, the production build, and `git diff --check` passed. All 547 tests passed with PostgreSQL and Redis (16 contracts, 51 web, 205 API, and 275 worker). B2 coverage includes normal admission, cooldown before worker start, fixed-window boundaries, concurrent requests, audit and metric redaction, and penalty expiry during a Redis outage. The build emitted the existing Next.js ESLint plugin detection warning.

## B3 · Repository Evidence Anti-Gaming

- Reused the GitHub scanner’s public, candidate-owned repository selection, scan cap, commit-pinned tree and blob inspection, starter filtering, and exact tree deduplication. The candidate evidence drawer shows starter and duplicate exclusions, template metadata, trivial implementation, repeated source, limited commit diversity, and shared implementation across repositories, with supporting files, count ratios, or commit references.
- Scoring version 2 caps each trivial repository’s contribution at 10 raw component points and omits it from the minimum repository count. A verified complete authored history with at least five comparable pairs and at least 80% unchanged trees reduces the repository’s GitHub Activity contribution by 25%, up to five points. Template configuration, repeated blobs, incomplete history samples, and shared-source patterns are advisory. Existing snapshots retain their scores and version.
- Repeated content requires at least five identical nontrivial blobs across at least 80% of inspected implementation paths. Two distinct trees with the same set of at least three substantial source blobs show a shared-source flag. Three or more matching trees indicate potential mass production. The checks cover supported, scanned evidence and can miss edits or identify intentional reuse. See [heuristic thresholds and limitations](docs/SCORING.md#repository-evidence-quality-scoring-version-2).
- Changed the worker’s GitHub analyzer, scanner, collection cache, and scoring modules, the shared assessment and candidate-report contracts, the candidate-report API, and the dashboard evidence drawer. Added collector, scoring, PostgreSQL snapshot, API, and dashboard regression coverage.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 557 tests passed with PostgreSQL and Redis (16 contracts, 52 web, 206 API, and 283 worker). The build emitted the existing Next.js ESLint plugin detection warning.

## B4 · Candidate JSON Report Export

- **Download JSON** and **Copy JSON** export the assessment displayed in the candidate dashboard, including an explicitly selected historical snapshot. The download is named `devrank-report.json`. If clipboard access is blocked, the dashboard displays selectable JSON.
- The document contains `schemaVersion: 1`, a UTC `exportedAt` timestamp, and a `report` object with `targetRole`, `latestScore` (the displayed snapshot), `difference`, `history`, `evidence`, `feedbackReport`, and `codeAnalysisReports`. The snapshot includes the evaluation timestamp, recorded scoring and rule versions, component scores and weighted points, Data Trust Score, and the dashboard's readiness explanation. Evidence includes recorded timestamps, provenance, freshness warnings, coverage, and repository quality findings and exclusions. Feedback includes its generation timestamp and source when available. Feedback and code analysis retain their advisory labels.
- Export uses the authenticated candidate report already loaded for the dashboard. The API checks candidate ownership, including ownership of the selected score and its run. Collection consent still governs new collection and AI processing. Candidates retain access to saved reports after consent withdrawal. Public scorecards and recruiter access retain their existing sharing rules. The export omits credentials, raw provider payloads, internal run and model metadata, and private recruiter notes.
- Older snapshots export `null` for unrecorded scoring versions and preserve available values. Optional evidence and advisory feedback reflect what was available when the report loaded. History follows the dashboard's limit of 20 entries. Exports are available once a score snapshot exists, including snapshots with a withheld overall score.
- Updated the candidate report service and shared contracts, the dashboard report and readiness explanation, and API and dashboard tests. Added the dashboard's `ReportExport.tsx` controls.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 560 tests passed with PostgreSQL and Redis (16 contracts, 54 web, 207 API, and 283 worker). Coverage includes ownership and consent withdrawal, payload accuracy and privacy, historical and legacy snapshots, download, and clipboard fallback. The production build emitted the existing Next.js ESLint plugin detection warning.

## B5 · Backend Platform Failure Hardening

- GitHub, Codeforces, authorized LeetCode collection, and public ownership checks use shared failure categories for transport errors, timeouts, HTTP errors, rate limits, malformed responses, missing profiles, and provider-specific failures. Verification preserves A6's status codes and reasons and adds an optional upstream reason and retry timestamp. A failed lookup leaves the current challenge available for another attempt.
- Verification uses one five-second deadline per lookup, caps response bodies at 512 KiB, and skips GitHub social and README requests once the public sources establish all requested links. A missing GitHub profile stops the lookup before any secondary requests. Verification records provider cooldowns in process memory. The worker shares cooldowns through Redis.
- BullMQ owns transient retries for queued collection. Completed checkpoints are reused. A provider deadline more than five minutes away lets the run proceed to scoring with the evidence already collected. Provider cooldowns are capped at 24 hours. GitHub cache revalidation reuses the fresh repository listing and keeps cached repository evidence out of the current run if revalidation fails.
- Failed fetches produce unavailable observations and never manufacture a zero. Unlinked sources remain missing. Successfully measured zero and explicitly entered manual zero retain their provenance. When a coding platform supplies no usable automated scoring evidence, saved manual stats remain available as self-reported evidence. Consent, account ownership checks, collection admission and pacing, and scoring policy v2 continue through their existing paths.
- Verification diagnostics record the platform, operation, reason, and available numeric HTTP status and retry timestamp. Collection records allowlisted failure information through the existing checkpoint logs and B1 metrics. These paths omit tokens, handles, URLs, and raw provider responses. B1 counts recorded collection outcomes, with verification diagnostics separate from those totals.
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 575 tests passed with PostgreSQL 16 and Redis 7 (16 contracts, 54 web, 216 API, and 289 worker). Coverage includes outages, malformed and timed-out responses, rate limits, challenge preservation, manual fallback, request counts, cache revalidation, and B1 telemetry. The full suite includes the existing A1–A6 and B1–B4 regressions. The production build emitted the existing Next.js ESLint plugin detection warning.
- Remaining limitations include process-local verification cooldowns, whole-platform retries for incomplete collection stages, and authorized transport requirements for automated LeetCode evidence. Local tests use simulated upstream responses. Provider-backed release checks remain pending.

## C1 · Score Validation, Fairness and Reliability Framework

- Added the final planned feature milestone as an offline CLI. The versioned synthetic dataset covers 12 base cases across SDE, Frontend, Backend, and Full Stack, plus 44 paired comparisons across 11 scenarios. V1 and v2 evaluate identical normalized evidence with the same frozen seed rules. Production uses v2 and existing assessments stay intact.
- The published synthetic report has zero independent human reference labels. It records deterministic policy behavior, coverage changes, and score sensitivity. Independent, adjudicated technical reviews can be imported with consent attestations for future validation. Reviewed reports use per-role MAE, RMSE, tie-aware Spearman, readiness confusion matrices and precision, recall, and F1. Numeric comparisons include a subset scored by both versions. Readiness includes Insufficient Data abstentions. Small human cohorts have a reporting floor.
- Losing coding evidence dropped the SDE fixture by 33.27 points. Losing GitHub observations produced four abstentions. Losing a deployment observation moved the Frontend fixture from 69.38 (Trainable) to 75.83 (Ready). The Full Stack fixture gained 7.15 points and stayed Ready. Moving one repository quality point across the eligibility floor increased the Backend fixture score by 11.37 points. Matched platform swaps, manual coding totals, and the small-versus-padded repository probe produced no overall score change. Manual fallback changed Data Trust. The isolated v2 trivial flag caused four additional abstentions and the repetitive-history finding reduced scores by up to 0.75 points.
- Updated the scoring engine's version selection, moved the existing seed defaults into a side-effect-free module, and added the validation modules, CLI, regression tests, and a checked-in JSON report. The scoring documentation describes reproduction, methodology, limitations, and the workflow for real consenting candidates. [Scoring documentation](docs/SCORING.md#offline-score-validation) · [Synthetic report](docs/validation/synthetic-v1.json)
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 584 tests passed with PostgreSQL 16 and Redis 7 (16 contracts, 54 web, 216 API, and 298 worker), including the existing A1–A6 and B1–B5 regressions and nine validation tests. The CLI reproduced the checked-in report byte for byte after formatting. The production build emitted the existing Next.js ESLint plugin detection warning.
- Remaining limitations include a narrow synthetic fixture set, a formula comparison scoped to current normalized evidence, and no independent candidate reference cohort. Accuracy, population fairness, and live-provider release claims require separate evidence.

## C1 Completion Review · C10 Public Methodology

- Added the public `/methodology` page and linked it from the home page footer. It explains the deterministic calculation, default role weights and readiness thresholds, Data Trust, evidence limits, repository quality checks, and the distinction between synthetic checks and independent technical validation. The static route skips Clerk so an identity provider lookup cannot delay access. A middleware regression test confirms that candidate routes still use the existing authentication path.
- Reproduced the Frontend readiness transition. The successful HTTPS observation contributed 12.50 points at 25% weight, producing 69.38 (Trainable). With the same URL and an unavailable probe, the remaining 75% of the weight was scaled to 100%, producing 75.83 (Ready). An observed HTTP 404 instead retained the 25% weight at zero and scored 56.88 (Trainable). Full Stack stayed Ready in both paired cases.
- The transition follows the documented optional-weight policy. A score or readiness label can rise as evidence coverage falls. The review records that limitation and adds a regression test for the three observation states. Scoring policy, collection and consent logic, and historical snapshots stay intact. The synthetic report still reproduces byte for byte. [Detailed scoring trace](docs/SCORING.md#deployment-coverage-and-the-ready-cutoff)
- Typecheck, lint, format check, the production build, and `git diff --check` passed. All 586 tests passed with PostgreSQL 16 and Redis 7 (16 contracts, 55 web, 216 API, and 299 worker). The production smoke test returned HTTP 200 for anonymous `/methodology` requests with Clerk configured and disabled. The home page link was verified with Clerk disabled. With the local Clerk configuration enabled, the existing home page request timed out. The build emitted ESLint plugin detection and Webpack cache warnings.
- Independent human validation and live-provider release checks remain pending.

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
| 11 | Authenticated GitHub REST Evidence Fetcher | COMPLETED |
| 12 | Schema-Guarded Codeforces & LeetCode Fetchers | COMPLETED |
| 13 | 4-Role Repository Technical Signal Scanner (Part 1: Signals) | COMPLETED |
| 14 | Repository Scanner (Part 2: Quality Filters & Deduplication) | COMPLETED |
| 15 | SSRF-Safe Deployment URL Verifier | COMPLETED |
| 16 | Deterministic Scoring Engine (Part 1: Component Evaluators) | COMPLETED |
| 17 | Deterministic Scoring Engine (Part 2: DB Rules, `Insufficient Data` & Snapshots) | COMPLETED |
| 18 | Redis & BullMQ Background Pipeline | COMPLETED |
| 19 | Candidate Pipeline Trigger & Status Polling APIs | COMPLETED |
| 20 | Redis External API & Repo Analysis Caching | COMPLETED |
| 21 | Grounded AI Feedback Report Service | COMPLETED |
| 22 | Prompt-Injection-Safe AI Code Analysis Service | COMPLETED |
| 23 | Candidate Report, Evidence Inspection, Shareable Scorecards & Secure Resume APIs | COMPLETED |
| 24 | Recruiter Job Postings, Discovery & CSV Export APIs | COMPLETED |
| 25 | Recruiter Comparison, Interview Stages & Outcome Calibration APIs | COMPLETED |
| 26 | Next.js App Foundation, Clerk Auth & Role Layouts | IMPLEMENTATION COMPLETE · LIVE VERIFICATION PENDING |
| 27 | Candidate Onboarding, Verification, Resume Upload & Consent UI | IMPLEMENTATION COMPLETE · LIVE VERIFICATION PENDING |
| 28 | Candidate Collection Progress, Scorecard & Report UI | IMPLEMENTATION COMPLETE · LIVE VERIFICATION PENDING |
| 29 | Recruiter Job Postings, Discovery, Comparison & Pipeline UI | IMPLEMENTATION COMPLETE · LIVE VERIFICATION PENDING |
| 30 | End-to-End Integration, Security & Final Release Audit | LOCAL AUDIT PASSED · LIVE VERIFICATION PENDING |

### Agreed Roadmap Upgrades (Days 6–27)
- **Auth, Verification & Privacy (Days 6, 9, 10):** Clerk GitHub OAuth auto-verification, Clerk user-sync webhook, verified GitHub profile/README cross-link auto-verification, and immediate exclusion from discovery queries upon consent revocation. Cache purging is planned with discovery caching.
- **Scanning & Security (Days 13–15):** Tests/CI/Docker depth weighting, fork/toy-repo filtering and scan caps, and DNS-level private/metadata IP SSRF blocking across redirects.
- **Scoring, Queue & AI Safety (Days 16–18, 21–22):** Run-over-run score diffs, raw README stripping before LLM prompts, evidence-hash feedback caching with deterministic fallback, per-candidate BullMQ locks, rate-limit backoff, and collection cooldowns.
- **Operations, Recruiter & Sharing Workflows (Days 19, 23–25):** Admin DLQ retry view, revocable shareable candidate scorecard links, recruiter blind-review toggle, explainable skill-overlap cards, and CSV pipeline export.
- **Secure Resume APIs (Day 23, planned):** Add candidate-owned PDF upload, server-side validation, private storage, and deletion. Recruiter access requires explicit, revocable resume-sharing permission. Resumes provide supplementary professional context only and have no direct impact on numerical scores. Candidates can skip the upload without penalty.
- **Candidate Onboarding (Day 27, planned):** Add skippable PDF resume upload and live project link steps after ownership verification and before consent. Integrate Day 23 validation and deletion, with resume sharing off by default. The journey continues through evaluation, scorecard, AI feedback, and opt-in recruiter discovery. [Planned candidate journey](PLAN.md#planned-candidate-journey)

## Day 30 Engineering Benchmarks

| Benchmark | Target | Day 30 local result |
| --- | --- | --- |
| Redis caching | At least 80% fewer outbound HTTP requests | 81.82% fewer (55 cold, 10 warm) |
| Evaluation concurrency | One admitted evaluation and zero duplicate jobs from 100 requests | 100 simultaneous requests, 1 accepted, 99 conflicts, 1 run, 1 queued job, 1 execution, 0 duplicates |

[Reproduction and raw counts](docs/RELEASE-AUDIT.md#benchmarks)

## Daily Execution Logs

*(Daily completion reports will be appended below as each day is verified.)*

## Day 30 — Final Integration, Security, Performance & Release Readiness

- **Status:** Local audit passed. Provider-backed verification and staging readiness checks remain pending.
- **Built:** Bound accounts to Clerk subjects, required verified invitation emails, serialized role selection, hardened API response and error handling, patched audited dependencies, and added a rules-only database seed and reproducible benchmarks.
- **Verification:** Independently confirmed the 498-test baseline. Typecheck, lint, format, all 502 tests, production build, nine migrations on a fresh database, dependency audit, and both controlled benchmarks passed.
- **Pending:** Complete signed-in candidate and recruiter journeys with a configured Clerk project and controlled provider accounts. Verify live structured OpenAI feedback and repository analysis. [Audit, browser evidence, and release gates](docs/RELEASE-AUDIT.md)

## Day 29 — Recruiter Job Postings, Discovery, Comparison & Pipeline UI

- **Status:** Implementation complete. Signed-in browser verification with a configured Clerk recruiter remains pending.
- **Built:** Added owned job management, scoped discovery and dossiers, same-role comparisons with stored evidence coverage and advisory highlights, shortlisting, pipeline stages and decisions, private review, audit history, and eligible calibration cohorts. CSV and resume downloads forward the current session and job context to the existing authorization checks. The API returns allowed pipeline actions and explicit score coverage for dossiers.
- **Checks:** The Day 28 baseline passed all 486 tests. Day 29 passed typecheck, lint, formatting, production build, and all 498 tests. Coverage includes recruiter ownership, current consent, blind review, incompatible comparisons, stage changes, and scoped downloads.
- **Browser verification:** Firefox confirmed production sign-in redirects for the recruiter dashboard, discovery, CSV, and resume routes. A separate dashboard fixture verified keyboard filters and comparison, job changes, shortlisting, hiring and feedback, blind review, and the calibration empty state. All four fixture views passed at 390, 820, and 1280 px in both themes.
- **Pending:** Verify the full signed-in recruiter workflow against a configured Clerk instance using an invited recruiter and consented candidates. Include private resume access, consent withdrawal, CSV export, and recorded decisions. Day 26 through Day 28 live verification requirements remain pending.

## Day 28 — Candidate Collection Progress, Scorecard & Report UI

- **Status:** Implementation complete. Signed-in verification with a configured Clerk instance remains pending.
- **Built:** The candidate dashboard shows role-based Developer and Data Trust Scores, readiness, component coverage, evidence and commit-pinned citations, advisory feedback and code analysis, and stored compatible comparisons. It tracks evaluation activity and prompts for manual fallback while preserving the existing consent, cooldown, and duplicate-submission controls. The dashboard can publish and revoke a public scorecard pinned to the selected snapshot. The authenticated status endpoint returns link metadata without its token.
- **Verification:** The Day 27 baseline passed all 477 tests. Day 28 passed typecheck, lint, formatting, build, and all 486 tests. Firefox confirmed production sign-in redirects and tested public scorecard rendering and revocation against the API with a seeded local assessment. A separate dashboard fixture exercised the keyboard-accessible evidence drawer, share controls, polling and manual fallback, and both themes at 390, 820, and 1280 px.
- **Pending:** Verify the authenticated dashboard, a live worker run, and candidate-driven publishing and revocation from the browser with a configured Clerk candidate. Day 26 and Day 27 live verification requirements still apply.

## Day 27 — Candidate Onboarding, Verification, Resume Upload & Consent UI

- **Status:** Implementation complete. Live signed-in browser verification remains pending.
- **Built:** Added a candidate-only wizard with PostgreSQL-backed progress, editable profile and target role, seven platform links, ownership challenges and GitHub cross-links, manual stats, optional private PDF management and deployment URLs, independent consent controls, and evaluation submission and status. Existing queue admission enforces consent, cooldown and duplicate prevention.
- **Verification:** Typecheck, lint, formatting, tests and production build passed. All 477 tests passed, including 10 new tests for wizard behavior, profile progress, PDF status and API errors. The migration applied to local PostgreSQL.
- **Browser verification:** Firefox verified production sign-in redirects for the wizard and PDF download. The wizard passed fixture-based checks for keyboard navigation, progress restoration, verification and unavailable data states, PDF upload and deletion, optional skips, consent, evaluation polling, theme persistence, and layouts at 390, 820 and 1280 px.
- **Pending:** Verify a signed-in candidate against a configured Clerk instance and representative live platform accounts. Verify the end-to-end browser submission with a running worker. Day 26 live Clerk verification also remains pending.

## Day 26 — Next.js App Foundation, Clerk Auth & Role Layouts

- **Status:** Implementation complete. Live Clerk sign-in and signed-in workspace browser verification are pending. Configure the web and API with the same Clerk instance and use separate candidate and invited recruiter accounts.
- **Built:** Finished the existing Next.js and Tailwind foundation, wired Clerk and the server-side contracts-based API client to account setup, and added separate candidate and recruiter layouts guarded by the API's persisted roles.
- **Verification:** Typecheck, lint, formatting and production build passed. All 467 tests passed, including 13 new tests for session and role protection and the API client. Firefox verified the public landing page at desktop and 390 px widths, keyboard skip navigation, theme persistence, both auth configuration states, and eight protected URL redirects with Clerk unconfigured.

## Day 25 — Recruiter Comparison, Interview Stages, Pipeline CSV Export & Calibration APIs
- **Status:** COMPLETED
- **Built:** Added job-scoped comparison with compatible assessment revisions, evidence coverage, verified skills, and grounded advisory highlights. Added shortlisting, audited pipeline transitions, private recruiter feedback, hiring decisions, and consent-filtered CSV exports. Calibration reads pinned assessments and terminal interview outcomes, groups by scoring policy, and suppresses metrics with too few distinct candidates or outcomes.
- **Verification:**
  - `npm run typecheck` passed.
  - `npm run lint` passed.
  - `npm run format:check` passed.
  - `npm test` passed with 454 tests, including eight new recruiter integration tests.
  - `npm run build` passed.
  - Local Prisma migration deployment passed.
- **Notes / Blockers:** No blockers. Existing entries without pinned snapshots do not contribute to calibration. Blind review masks direct identifiers, and consent revocation applies to subsequent reads. Previously downloaded data can still be retained by recipients.

## Day 24 — Recruiter Jobs, Discovery, Blind Review & CSV Export
- **Status:** COMPLETED
- **Built:** Added owned recruiter job lifecycle APIs, stored score and evidence filters, skill overlap, and bounded candidate exports. Discovery checks current consent in PostgreSQL. Blind review uses scoped opaque references and a technical field allowlist. Named contact access requires its own grant, and resume downloads require an eligible non-blind job. CSV export escapes formula-like values and records an audit event.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (446 passed, including 7 new recruiter API integration cases)
  - `npm run build`: PASS
  - Local Prisma migration deployment: PASS
- **Notes / Blockers:** None. Blind review removes direct identifiers. Technical profiles can still be correlated with external information, and consent revocation applies to subsequent reads and exports.

## Day 23 — Candidate Reports, Shareable Scorecards & Secure Resume APIs
- **Status:** COMPLETED
- **Built:** Added owner-only report and evidence APIs with stored score history, provenance, coverage, and labeled advisory findings. Added expiring scorecard links pinned to immutable snapshots, SHA-256 token storage, and immediate revocation. Added private PostgreSQL resume storage with bounded PDF validation, authenticated attachment downloads, and transactional deletion. Recruiter downloads require both separate resume consent and an open job-pipeline relationship. Resume operations are separate from scoring and OpenAI.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (439 passed, including 10 new API integration cases)
  - `npm run build`: PASS
  - Prisma schema validation and local migration deployment: PASS
- **Notes / Blockers:** None. PDF checks cover structure and known active features. Malware scanning, at-rest storage controls, and backup retention are described in [ARCHITECTURE.md](docs/ARCHITECTURE.md#private-pdf-resumes).

## Day 22 — Prompt-Injection-Safe AI Code Analysis Service
- **Status:** COMPLETED
- **Built:** Added bounded sampling of commit-verified source and test files in the existing GitHub scanner. The OpenAI request contains only structural observations and opaque file references. The worker validates each reference, renders advisory findings with commit-pinned citations, and uses deterministic fallback when needed. The existing BullMQ run stores reports after consent and account checks. Redis caches validated selections by candidate, account, repository revision, evidence hash, and model, prompt, and schema versions. The deterministic scorer retains control of scores and readiness.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (429 passed, including 16 new offline cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Provider tests used offline fixtures. The review is static and limited to sampled patterns.

## Day 21 — Grounded AI Feedback Report Service
- **Status:** COMPLETED
- **Built:** Integrated OpenAI Structured Outputs into the existing BullMQ feedback phase. The model selects findings from a sanitized score snapshot. The worker validates each reference and renders cited role summaries, strengths, gaps, and improvement steps. Scoring and readiness remain deterministic. The Day 17 cache scopes AI reports by candidate, role, evidence hash, model, prompt version, and schema version. The worker checks consent before each request and before persistence. Missing credentials, provider failures, and invalid responses use the deterministic fallback.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (413 passed, including 21 new offline cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. The OpenAI transport was verified with offline fixtures. PostgreSQL and Redis backed the integration tests.

## Day 20 — Redis External API & Repo Analysis Caching
- **Status:** COMPLETED
- **Built:** Added validated Redis caches for GitHub, Codeforces, authorized LeetCode, and repository analysis. Keys include candidate scope, platform account revision, refresh generation, and schema version. Repository entries also include repository identity, commit, and tree. Cache reuse preserves observation timestamps and provenance. Force refresh and relinking invalidate prior entries, and cache outages fall back to guarded collection.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (392 passed, including 10 new cache integration tests)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Earlier API timeouts did not reproduce. Two Vitest workers reduced peak PostgreSQL sessions from 40 to 18 in local measurements. Assertions and timeout settings were preserved.

## Day 19 — Candidate Pipeline Trigger, Status Polling & Admin DLQ Retry APIs
- **Status:** COMPLETED
- **Built:** Added candidate collection and status endpoints with ownership, consent, cooldown, and atomic admission checks. Status returns progress, manual fallback platforms, and ordered sanitized events. Added administrator-only failed-job listing and idempotent replay with fresh eligibility and consent checks. Each replay preserves the original run and records its successor and administrator in the audit log. The API and worker share the queue publisher, and PostgreSQL queue intent supports recovery after Redis outages.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (382 passed, including 14 new API integration tests)
  - `npm run build`: PASS
- **Notes / Blockers:** None. The full suite passed with two Vitest workers after test timeouts on the initial run. Accepted requests return 202 after PostgreSQL commits the queue intent. An administrator replay creates one successor per failed job and applies the candidate's cooldown.

## Day 18 — Redis & BullMQ Background Pipeline
- **Status:** COMPLETED
- **Built:** Added the Redis-backed BullMQ worker and integrated platform collection, repository scanning, deployment verification, scoring, and deterministic feedback. Candidate leases and PostgreSQL admission checks serialize runs and enforce cooldowns. The worker rechecks consent before outbound requests and retries, honors upstream rate limits, and persists progress, events, partial evidence, manual fallback flags, and structured failure codes. Checkpoints and stable job IDs support retry and stalled-job recovery. Worker shutdown drains active jobs.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (368 passed, including 11 new PostgreSQL and Redis integration tests)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Cooldowns start at admission. Collection events and checkpoints use the existing `CollectionRun.metadata` field. Exhausted upstream retries can still yield an assessment using the evidence collected.

## Day 17 — Deterministic Scoring Engine (Part 2: DB Rules, Sanitization & Feedback Caching)
- **Status:** COMPLETED
- **Built:** Loaded active PostgreSQL rules for all four roles and reused the Day 16 evaluators. Added baseline checks, proportional redistribution of missing optional weight, zero credit and readiness caps for missing required components, and configured readiness and confidence thresholds. Stored immutable candidate-run snapshots with versions, evidence provenance, and compatible score differences. Added an allowlist for prompt evidence and candidate-scoped PostgreSQL feedback caching with deterministic fallback. Documented the scoring policy in [SCORING.md](docs/SCORING.md).
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (357 passed, including 24 new Day 17 cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Baseline counts use observed platforms and distinct accepted repository scans. Resumes have zero scoring impact. OpenAI integration is scheduled for Day 21.

## Day 16 — Deterministic Scoring Engine (Part 1: Evaluators & Run-Over-Run Diffs)
- **Status:** COMPLETED
- **Built:** Added eight pure scoring components for SDE, Frontend, Backend, and Full Stack. The evaluators reuse validated collector evidence, quality exclusions, and Git tree deduplication. They report missing, unavailable, observed-zero, and lower-bound results. Data Trust counts each eligible observation once and reports verified ownership separately. Run-over-run comparisons check snapshot compatibility and show score, trust, availability, and effective-weight changes. Documented formulas and thresholds in [SCORING.md](docs/SCORING.md).
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (333 passed, including 41 new scoring cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Deployment credit has a 50-point ceiling because the verifier measures reachability. Resumes are outside the scoring inputs.

## Day 15 — DNS-Level SSRF-Safe Deployment URL Verifier
- **Status:** COMPLETED
- **Built:** Added a worker verifier for HTTP and HTTPS on their default ports. It rejects URL credentials, checks every A and AAAA answer for non-public and cloud metadata addresses, and connects directly to a validated IP while preserving HTTP authority and TLS identity. It revalidates each redirect and follows at most three. One five-second deadline covers DNS and the entire request chain. Response headers and bodies are capped at 8 KiB and 256 KiB, respectively. The verifier returns evidence validated by `DeploymentVerificationSchema` and a structured failure reason. Recorded URLs omit queries and fragments.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (292 passed, including 83 new offline security cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. A successful probe records that the deployment served a bounded 2xx response. Ownership and project quality require separate evidence.

## Day 14 — Repository Quality Filters & Deduplication
- **Status:** COMPLETED
- **Built:** Added deterministic GitHub repository selection and a configurable per-candidate inspection cap (default 10, newest push first and GitHub ID as the tie-breaker). Excluded forks, confirmed empty trees, and trees containing only recognized starter content. Hardened detection against dummy tests, inactive and no-op workflows, placeholder container and tooling configuration, and empty documentation. Exact Git tree keys deduplicate repository evidence, and file evidence keys deduplicate repeated citations. Validated snapshots and evidence with the existing contracts and recorded exclusion reasons and Git provenance.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (209 passed, including 69 worker tests and 8 new offline cases)
  - `npm run build`: PASS
- **Notes / Blockers:** None. The cap applies to inspection attempts, and capped GitHub activity aggregates are marked incomplete. Starter exclusions require a complete inventory with recognized contents, so uncertain cases remain eligible.

## Day 13 — 4-Role Repository Technical Signal Scanner
- **Status:** COMPLETED
- **Built:** Integrated a static repository scanner into the GitHub collector. It detects frontend and backend frameworks, API routes, database schemas and migrations, unit and integration tests, CI/CD, Dockerfiles, Compose, linting, typechecking, documentation, and architecture across root projects and monorepos. It records deterministic engineering-depth weights and cites the default-branch commit, Git tree, and files behind each signal. Outputs validate against `RepositoryDetectedSignalsSchema` and `RepositoryEvidenceSchema`.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (201 passed, including 61 worker tests)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Truncated trees and incomplete file reads preserve confirmed signals and identify unavailable evidence. If the commit count is unavailable, the scan remains available without a `RepositoryEvidence` record. Toy-repo filtering, deduplication, and candidate-level scan caps stay scheduled for Day 14.

## Day 12 — Schema-Guarded Codeforces & LeetCode Fetchers
- **Status:** COMPLETED
- **Built:** Added a paced collector for the official Codeforces API covering profile ratings, rated contest history, and distinct accepted problems from paginated public submissions. Added a Zod-validated LeetCode GraphQL collector covering solved difficulty counts, activity, ratings, and attended contests. Both collectors produce validated platform snapshots with provenance, preserve validated evidence through partial failures, and distinguish unavailable metrics from observed zeros. LeetCode returns `manualFallbackRequired` on request failures or schema changes. The collectors reuse the GitHub client's response size limit and `Retry-After` parsing.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (190 passed, including 29 new offline collector tests)
  - `npm run build`: PASS
- **Notes / Blockers:** No verification blockers. Live LeetCode collection requires an authorized GraphQL transport. Until one is configured, the collector returns manual fallback. Codeforces scans up to 10,000 public submissions per collection and exposes when submission aggregates are lower bounds. [LeetCode terms](https://leetcode.com/terms/) · [LeetCode robots.txt](https://leetcode.com/robots.txt)

## Day 11 — Authenticated GitHub REST Evidence Fetcher
- **Status:** COMPLETED
- **Built:** Implemented injectable REST collection for public GitHub profiles, paginated public non-fork repositories, per-repository language bytes, push dates, and commits authored by the candidate on each default branch. The client supports user OAuth with `GITHUB_TOKEN` fallback, timeouts, bounded exponential retries, and primary and secondary rate-limit cooldowns. The collector validates normalized evidence and shared platform snapshots, records source and scope, and preserves successful data with structured issues for partial failures.
- **Verification:**
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run format:check`: PASS
  - `npm test`: PASS (161 passed, including 18 offline GitHub REST tests and 3 existing analyzer tests)
  - `npm run build`: PASS
- **Notes / Blockers:** None. Commit totals are marked as lower bounds when GitHub supplies a next page without a last-page count or when some repositories could not be counted. Repository analysis and depth signals are deferred to Day 13. Toy-repo filtering and scan caps are deferred to Day 14.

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

- Added contact intake, account ticket tracking and admin support management.
  Verified the additive support migration on disposable data and applied it to
  the local development database.

## R1 audit repair — partial, not accepted

Inspected the clean checkout at c35550f on 18 December. The previously recorded
739-test result is historical. Installed svix 2.11.1 delegates verification with
jsonParse disabled and returns undefined. The webhook incorrectly treated that
return value as an event. Removed that cast, require the captured raw payload,
parse separately after authentication, and validate identity fields before writes.

New installed-SDK contract tests: 5 passed, 0 failed, 0 skipped. These cover the
undefined return and tampering, missing headers, expired signatures and malformed
signed data. They deliberately mock database access, not the verifier; they do
not establish persisted-state acceptance. Repository typecheck passed.

R1 remains incomplete: reproduce the original HTTP 500 and signed update/delete
success through the default application on disposable PostgreSQL/Redis; implement
transactional delivery ordering and deletion tombstones; persist provider proof
and explicit unlink intent with R2-compatible metadata; distinguish provider
outages in API/web sessions. Complete lifecycle, rollback, concurrency and stale
event regression tests, migration upgrade/drift checks if needed, the full suite
and isolated production build. No databases were written and no migration was
added. Live Clerk delivery remains a separate staging check. No deployment,
commit or staging was performed.

## R1 continuation — implementation and acceptance checkpoint

Preserved the prior webhook work and existing tsbuildinfo modification. Used
`/home/darshan/Projects/devrank`; no repository AGENTS.md was found. Disposable
PostgreSQL/Redis ran only on 58432/58379, with database/user and Redis connectivity
verified before writes. No live Clerk calls, existing database writes, environment
file changes, staging, commits or deployment.

C1: mounted the default webhook before JSON parsing; authenticate raw UTF-8 bytes,
then validate. Added transactional delivery receipts, subject locks, ordered
versions (object timestamp plus event timestamp tie-breaker), and permanent
subject deletion tombstones shared with sign-in synchronization. Equal version
pairs are ambiguous and acknowledged without mutation. Failed transactions remain
retryable. An isolated pre-fix copy reproduced HTTP 500 with the installed signer;
the repaired default app returns 200 and persists signed updates/deletions. Real
PostgreSQL tests cover concurrent duplicates, rollback/retry, stale updates,
post-deletion updates, invalid/missing/expired/tampered signatures, malformed signed
JSON/fields and unrelated JSON parsing. No verifier/database mock in those tests.

H3: persist Clerk/challenge proof source and stable provider IDs, preserve
independent proofs, handle provider removal and changes, and retain explicit
GitHub disconnect intent on the candidate profile after account deletion. Missing
provider fields are partial observations. Explicit link clears disconnect intent
with verified proof. Tests exercise actual link/unlink routes, later webhook
requests, missing fields, stable-ID/handle change, stale updates and independent
proof preservation. Account revision changes invalidate worker cache keys;
historical scores/snapshots are unchanged. Legacy unknown-source proofs are not
misclassified by migration; operator review/reverification remains necessary.

M3: distinguish rejected credentials from dependency failures; 503 responses are
sanitized with request IDs and Retry-After. Provider lookup configuration failures
also stay out of the user reauthentication path. Web outage handling fails closed,
retains API request IDs and avoids sign-in redirects. Safe explicit return paths
are retained. Tests cover pending/expired credentials, rate limits/outages,
no-access/no-secret responses, role rules and recovery after failure.

Three additive migrations were applied to disposable stores. A populated baseline
upgrade preserved a synthetic user, candidate profile and verified legacy account;
unknown proof metadata remains null. Schema drift check: no difference detected.
Operator steps and ordering/legacy-proof limitations are in
`docs/R1-CLERK-SYNCHRONIZATION.md`. Apply migrations and regenerate clients before
releasing matching code; no migration was applied to the user's database.

The first broad run found two test-double failures: untyped invalid-credential
errors now correctly represent unknown service failures, and the DB-unavailable
fixture needed to target the new transaction boundary. Updated those fixtures
without changing their intended 401/503 expectations. Subsequent runs passed.
Final verification and temporary-resource cleanup are recorded below.

Final R1 local verification: **759 passed, 0 failed, 0 skipped** (18 contracts,
147 web, 295 API, 299 worker). Repository typecheck, lint, format check and
`git diff --check` passed. Production workspace build passed in an isolated copy
with environment files excluded; existing Next.js output was not touched. Next
reported its existing ESLint-plugin detection/cache warnings. The temporary
PostgreSQL/Redis containers and isolated copies were removed; existing services
were left running. No screenshots or live identities were used.

**Local R1 implementation complete.** Production acceptance remains pending the
three migrations, legacy-proof review/reverification, and live Clerk staging
checks. Web behavior was exercised in the repository's mocked-provider unit tests;
API webhook evidence used local HTTP, the installed Svix signer/verifier and real
disposable Prisma/PostgreSQL persistence. The old 739-test audit is historical.

## R2 audit repair — direct platform ownership and external assessment eligibility

Started from the clean R1 checkout at `b7e475d`. The 739 passing tests from
`c35550f` are historical. Scope was H1, H2, M6 and M7.

- **H1** — The GitHub cross-link route previously reserved destination
  handles and logged verification. It now records a dated reference. A
  supported destination challenge or matching Clerk provider identity is
  required to reserve a handle. The application serializes claims and
  enforces unique active handles and stable provider identities in
  PostgreSQL. Fixtures cover simultaneous claims, expiry and reclamation,
  account changes during verification, and a renamed provider account.
- **H2** — Discovery, comparison, exports and sharing previously accepted
  legacy scores and repository skills without current ownership. External
  claims now use immutable worker attribution, current proof and applicable
  consent. The same synthetic candidate kept a private score of 99 throughout.
  Its unproved snapshot had no rank, filter match, skill claim, CSV score, PDF
  or new public link. A fresh attributed snapshot fixture earned the score
  and skills externally. Revocation, account replacement or consent
  withdrawal withheld the relevant claims again. Blind review and
  professional profile publishing passed regression checks.
- **M6** — Setup advertised automatic collection for providers with no
  collector or default transport. The API and worker now use a shared
  capability registry. The LeetCode mode checks worker readiness and the
  configured authorized gateway. Fixture coverage includes manual, authorized,
  unhealthy and mixed-worker modes. The provider matrix is in the R2 guide.
- **M7** — Data Trust was rendered as confidence. Owner and recruiter views,
  PDF and public scorecards now describe source share, ownership and
  coverage separately. Legacy snapshots without direct attribution show
  unknown ownership. The Data Trust formula remains unchanged.

Fresh migration and populated R1 upgrade passed on disposable PostgreSQL.
The populated fixture preserved nine linked accounts, self-reported stats,
a historical score, its public share pointer and audit events. Three
substantiated proofs retained exclusivity. Cross-link, ambiguous, expired
and duplicate stable-ID claims were released. Delivered and pending
cross-link notification records were corrected. Prisma reported zero schema
drift on both final databases. PostgreSQL also rejected a duplicate stable
provider ID through the database index.

The focused HTTP, worker and rendered-view tests used synthetic records,
local PostgreSQL/Redis and mocked upstreams. A warm-cache regression verifies
that a recycled GitHub handle does not produce new attributed evidence.
Existing positive fixtures now supply proof bindings and current consent.
Legacy fixtures retain their private results and assert external withholding.
CSV expectations include the withholding-reason column. LeetCode challenge
tests use a supported destination.

[R2 platform capability matrix, operator deployment and recovery, and R3
handoff](docs/R2-PLATFORM-OWNERSHIP.md). R3 still needs to calculate the
attributable subset for mixed evidence, including deployment attribution,
coverage and readiness. Live provider and authorized gateway checks remain
pending. The user's existing databases, Next.js output and Git index were
left untouched.

Final repository verification passed with **768 tests, 0 failures, 0 skips**
(18 contracts, 151 web, 296 API, 303 worker). Typecheck, lint, format check,
`git diff --check` and the isolated production build passed. Earlier runs
caught the warm-cache identity gap and a misplaced Next.js client directive,
both corrected. The successful build emitted the known ESLint plugin
detection and webpack serialization warnings. Disposable containers,
anonymous volumes and the isolated build checkout were removed.

## R3 audit repair — evidence incentives and assessment publication

Started from a clean R2 checkout at `ec1a763`. Reproduced the 18 December cases on this checkout and kept the original 739-test audit count as history. All examples below are synthetic.

- **H6 addressed for external decisions.** Frontend V2 scored 69.38 Trainable with HTTPS and 75.83 Ready without it. Full Stack scored 90.52 and 97.67. Fixed shares would stop the gain but cap supported Frontend at 75 if deployment could never earn attributable credit. V3 excludes deployment from scope consistently and fixes every remaining share. The same inputs score 75.83 and 97.67 respectively under all four probe conditions. Private V2 retains distinct missing, unavailable, observed failure and positive evidence, including its original redistribution behavior.
- **H7 addressed.** Maximum manual claims alongside fetched coding still change private Backend from 69.21 to 79.46 and SDE from 42.98 to 70.32. Supported totals stay 69.21 and 42.98. Removing the fetched source leaves Backend at 64.46 and SDE at Insufficient Data. Worker snapshots store a separate proof-bound subset with fresh coverage, trust and provenance. Discovery, filters, ranking, comparison, exports, calibration, PDFs and public shares use it under R2 privacy gates.
- **M5 addressed.** Default selection requires a completed run and prefers sufficient attributed results. A failed 62 left a published 91 in place. Completion with unavailable advisory text can publish a valid deterministic checkpoint. Late completions respect scoring time and repeated scoring retains its snapshot. Pinned links and shortlists stay pinned. Score order separates roles and revisions. Historical rows, seed weights and rule versions remain unchanged.
- **M8 and O3 addressed.** Observation dates drive fresh, stale or unknown status beside experimental readiness. Discovery filters before count, pagination and CSV. Reassessment guidance points to stale or unavailable sources. No provider recovery is inferred and no evaluation is automatically requested.
- **H8 remains open.** [Synthetic report v2](docs/validation/synthetic-v2.json) covers 12 base profiles, 76 matched comparisons and zero human references. V2 abstained on 12 variants and V3 on 26. V3 changed readiness on 23 variants including abstentions. Squashed history still caused two adverse readiness transitions. Original rule hashes, V1/V2 base results and the 44 original paired comparison summaries matched the archive. Two independently generated reports matched the new file byte-for-byte (SHA-256 `04222a5c6bd335e0e7f99100287e03280cc9746032e9f2b89a4bfefc9d070e96`). The [validation protocol](docs/SCORING.md#validation-with-consenting-candidates) covers consent, representation, blinded reviews, agreement and error metrics. Live provider behavior, human accuracy and fairness remain unverified.

The initial focused API run found incorrect null ordering in private legacy history and a detail expectation missing the new effective weight and points. Both were corrected. Regression fixtures now distinguish completed baselines from in-progress runs. CSV assertions cover experimental readiness, revision metadata and explicit unknown freshness. The archived benchmark remains intact.

[Rollout](docs/SCORING.md#rollout) requires compatible readers and workers plus a CSV consumer update. No R3 migration, seed, automatic reassessment or historical rewrite is needed.

Final verification passed with **779 tests, 0 failures and 0 skips** (18 contracts, 153 web, 300 API and 308 worker). Focused regressions ran first, including a newer coding observation with a different proof. Only the proof-bound row supplied the score and freshness, and expiry withheld it. Repository typecheck, lint, format check, isolated production build and `git diff --check` passed. Next.js reported ESLint plugin detection and the cold build reported Webpack cache serialization. Tests used disposable PostgreSQL 18 and Redis with synthetic data and provider fixtures. The isolated build and disposable stores were removed. Existing services, databases, Next.js output and the Git index were left untouched.

## R4 audit repair — privacy and recruiter workflows

Started from clean `4972448` after R3. The 739-test audit at `c35550f` is historical. R4 uses the existing user roles, R1 subject lock, R2 ownership checks, R3 supported assessment and the current support, settings and admin interfaces. See [policy, retention and operator guidance](docs/R4-PRIVACY.md).

| Finding | Local result and evidence |
| --- | --- |
| H4 | Before conversion, synthetic data included a grant, share and pending run. Baseline acceptance kept all three. R4 removes the share, turns off participation and grants, and fails active work atomically. Forced conflict rolls back. Concurrent acceptance returns 200 and 409. In-flight analysis is discarded after a role change. Converted owners retain JSON export and separate history removal. Candidate operations remain forbidden. |
| M1 | The baseline accepted arbitrary grant versions. Missing, stale and future grant versions now return 409. Withdrawal still works. Existing grants stand for unchanged purposes. |
| M2 | The old SetNull relation left ticket identifiers and conversations behind. A signed terminal deletion now removes owned threads, related notifications including staff delivery records, and identifying audit data. Repeated delivery is safe. Completion uses a constant identifier and the replay marker is hashed. Guest and historical orphan records require separate review. |
| M9 | Repository-backed suggestions and aliases use the same signal names as discovery. Postgres and React.js normalize to PostgreSQL and React. Coaching stays visible for human review. |
| M10 | Changing target role previously returned zero pipeline entries. R4 keeps the original job and score pin, shows changed eligibility and withholds the pin on loss of collection consent. Discovery withdrawal still returns zero. Blind output omits identity and private text. |
| M11 | Baseline direct admission without a score returned 201 on a job with a floor. R4 enforces the role and supported floor, including a mixed-source 84.71 score against an 85 minimum. Preference exceptions require explicit acknowledgment and an audit event. |
| M12 | Expiry previously appeared as Approved alone and returning to an old address could restore token use. Expiry and revocation now offer admin reissue or cancellation. Email change and owner cancellation invalidate old tokens and allow fresh review. Other accounts cannot accept or cancel. |
| L1 | Two competing note edits previously returned 200 twice. With the same displayed revision they now return 200 and 409. Competing decisions also produce one winner. Private fields require a revision. Drafts survive conflict in the tab. |
| O1 | The assessment breakdown reuses support. Another owner's snapshot and an unknown component both return 404. Staff can reply with a resolution and resolve the ticket without changing scores. |
| O2 | The personal export lists only times and actions for completed named API disclosures and CSV inclusion. Browser receipt, file saves, blind reviews and historical activity are excluded. Recording after HTTP finish is best effort. |

Synthetic API probes ran against the baseline and repaired code with disposable loopback PostgreSQL 18 and Redis. Chromium rendered both versions with fixture actions at 320 and 1440 px. The application reached review with long responses at both widths. Baseline lacked conversion, role-change, expired-invitation and edit-recovery explanations. R4 displayed all four, sent the displayed revision and kept the draft. Both versions showed invitation denial, removed the dossier on a denied request and allowed withdrawal. Long job text, skill suggestions, manual review and override controls fit without document overflow. These checks use component fixtures. No live identity, provider, production or human acceptance checks ran.

Tests now supply the displayed policy and revision, expect canonical skill names, require anonymous deletion completion and reject old invitations after an email round trip. The first full run caught a converted-account retry returning 404. Restoring the existing 403 contract fixed it without changing the test. The local ignored Prisma client predated R2. All validation used regenerated clients and isolated build directories outside the checkout.

No schema change, seed, cleanup, deployment or historical rewrite. Coordinate compatible identity readers, workers and web clients. The owner still needs to approve retention durations and review legacy records, guest handling, logging, backup deletion and restore procedures.

Final validation on disposable PostgreSQL 18 and Redis 8.0.5 passed 787 tests across 63 files (18 contracts, 156 web, 304 API and 309 worker). Zero failures and zero skips. The final focused reruns passed 57 API and 38 web tests. Repository typecheck, lint, format check, isolated production build and `git diff --check` passed. A temporary storage quota interrupted one build. Removing superseded fixture copies and rebuilding cleanly resolved it. Next.js warned about Webpack cache serialization and ESLint plugin detection. No R4 migration or populated upgrade test was needed.

## R5 audit repair — operation budgets and queue recovery

Started from clean R4 commit `8dc1bf8`. The 739 tests at `c35550f` are historical. See [operation inventory, reproduction, measurements and rollout](docs/R5-OPERATIONS.md).

| Finding | Local result |
| --- | --- |
| H5 | Configurable Redis windows protect discovery, hiring mutations, exports, verification, resume processing, reports and publication per authenticated account. Consent, ownership, cooldown, provider pacing and deduplication remain. Protected operations return 429 with a retry deadline or 503 with retry guidance during Redis failure. Rejection counts contain only operation and count. |
| M4 | Both public pages use the guest support ingress pattern and separate 120/minute visitor budgets. Verified trusted visitors, untrusted forwarding, boundaries, expiry, account isolation, Redis failure and reconnection. Enable forwarding only after securing ingress and explicitly listing trusted API peers. |
| M14 | Reproduced the historical assertion failure with 1 accepted, 4 conflicts and 95 penalties. Replaced the expected 99 conflicts with checks against the active policy and persisted penalty. A clean 100-request run gave the same split, 1 waiting job, 1 durable run, 1 start, 1 completion and 1 linked backend score of 0. No late duplicate appeared through reconciliation. Cache fixture calls fell from 55 to 10 with elapsed times of 28,396 and 848 ms. These observations do not establish exactly-once execution. |
| M16 | For 2,000 tied scores the first comparison read fell from 2,000 rows to 16 and 18 to 5 ms. Pagination reaches older matches. The 300-profile discovery query stayed at four driver calls, 20 to 17 ms. Streaming complete exports in pages of 128 raised 20 calls to 66 and 27 to 52 ms. A 501-row stale-run probe fell to 50 rows per interval with wraparound. No new index or migration. |
| M17 | A poll recovered 127 events beyond the former 50-row limit. Two consumers recovered 101 more, leaving 228 notifications and zero owner recovery rows. Five batches and a two-second start deadline bound polling. Tested backoff, concurrent claims and graceful shutdown. Structured telemetry covers oldest age, pending and recovery counts, retries and failures. |

Rebuilt stale generated Prisma and contract artifacts in the isolated workspace. Focused reruns passed 259 tests (195 API, 55 worker, 9 web). The initial focused run exposed fixture windows shared across recruiter cases, direct-peer test interference, invalid uploads consuming the budget before header validation, and incomplete synthetic pipeline metadata. Corrected these without relaxing production thresholds or deleting assertions.

Full verification passed 800 tests in 67 files (18 contracts, 158 web, 311 API, 313 worker), zero failures and zero skips. Repository typecheck, lint, format check, isolated production build and `git diff --check` passed. PostgreSQL driver warnings about overlapping queries and Next.js Webpack serialization and ESLint plugin warnings remain. All database and queue writes used disposable PostgreSQL 18.7 and Redis 8.0.5. No live providers, production ingress, saturation, heap profiling or deployment checks ran. Rebuild generated artifacts before local reproduction. Review proxy trust and tune budgets using aggregate counts before rollout.

## R6 audit repair — recoverable deployment and guest support

Started from clean R5 commit `3a405d7` with 800 recorded tests. The 739-test audit at `c35550f` is historical. See the [release, recovery and staging checklist](docs/R6-RELEASE.md).

| Finding | Local result |
| --- | --- |
| M15 | Previously the demo seed created an admin and readiness checked PostgreSQL alone. Production rejects demo seeding. A fresh rules-only seed created four active rules and zero users. The operator CLI checks a verified Clerk subject and matching local ID with a dry-run fingerprint. Competing approved fixture accounts yielded one elevation and one audit row. Invalid bindings, unverified identity, bad confirmation and repeat attempts were denied. Erasure kept the installation closed. |
| M13 | Previously guest staff responses remained internal without a follow-up record. Guests now see the manual email policy before submission. Admin controls separate internal notes, unsent drafts, failed sends and staff confirmations. Concurrent confirmations produced 200 and 409. Tests retained account ownership and guest thread isolation. A staff confirmation does not prove receipt. |
| O4 | No approved transactional channel was found. Automated invitation delivery stays disabled. Existing private distribution, recipient checks, expiry, revocation and single-use safeguards remain. Provider prerequisites are documented. |

The new `20261219000000_guest_response` migration applied to fresh and populated disposable PostgreSQL 18.7 databases. An existing guest note retained its text with null response state. Schema diff reported no drift. The isolated restore command recreated a fresh cluster, migrated, seeded rules, dumped and restored synthetic data to another database, and verified relational joins, response state, rule count, migration checksums, status and schema.

Built web, API and worker processes refused missing publishable key, Clerk secret and Redis URL respectively. With temporary configuration, API liveness stayed 200 during PostgreSQL and Redis outages. Readiness returned 503 before worker startup, 200 after heartbeat, 503 with an inactive role, 200 after reactivation and 503 after worker shutdown. The operator probe reported empty notification queues and manual LeetCode fallback. Tests covered pending migrations and notification backlog degradation. SIGTERM shutdown passed.

Focused reruns passed 74 tests (60 API, 12 web and 2 worker). An intermediate focused suite hit a PostgreSQL deadlock during recruiter fixture teardown against a concurrent notification insert. Cleaning that fixture's outbox rows before deleting users fixed the lock order without changing assertions. The readiness test now supplies rules and a worker fixture because PostgreSQL alone no longer satisfies the endpoint.

Final repository validation passed 808 tests in 68 files (18 contracts, 161 web, 316 API, 313 worker), zero failures and zero skips. Typecheck, lint, format check, isolated production build and `git diff --check` passed. The PostgreSQL driver emitted overlapping-query deprecation warnings. Next.js warned about Webpack cache serialization and ESLint plugin detection.

Before deployment, apply the migration, verify configuration and ingress, provision the first administrator under operator control and test real Clerk redirects, signed lifecycle webhooks and support-only deletion in staging. Approve and provision the mailbox, backup schedule, retention, recovery objectives and monitoring. No real identity, provider, email, production restoration or deployment was exercised.

## R7 audit repair — UI and release rehearsal

Started from clean `8b75942` on 19 December. The [release report](docs/R7-RELEASE.md) covers all 33 entries, screenshots, test boundaries, timings, release decisions and assigned manual checks. The December 18 result is historical.

- **L2 fixed locally.** At 320 and 375 px the two-candidate table split row labels. At 390 they fit narrowly. Kept the existing focusable table region, gave two profiles a 24rem minimum and added visible keyboard guidance. Checked both blind candidates, long skills, arrows, mobile through desktop and both themes without document overflow.
- **L3 fixed locally.** Axe flagged the standalone notification list. A named section now encloses the list, preserving individual status and alert roles. Keyboard dismissal moves to a neighboring notice or restores prior focus. Comparison and retry failures now have one announcement source each. Ten fixture and eight public release-page axe scans returned zero violations. Human screen-reader checks remain pending.

Final checks passed with **809 tests, 0 failures, 0 skips** across 68 files, typecheck, lint, formatting, isolated production build and diff check. A missing generated Prisma client, a Toast formatting warning and an interrupted suite were resolved before the final run. The signed lifecycle tests, scoring reproduction, real queue benchmarks, recovery and populated migration and restore drills used disposable stores and synthetic records. No R7 migration. No existing database or Next output changes, staging, deployment or live provider use.

Local synthetic demonstration only. Controlled staging requires operator authorization and isolation. Hold beta, real hiring and unrestricted production. H8 remains open without independent reviews. Retention, support delivery, ingress, deployed recovery and capacity still require owner verification.

## Walkthrough review and public navigation repair · 19 December 2026

Reviewed the local 1920 × 990 desktop recording from 00:00 through 03:33.77 in chronological order with FFmpeg. Sampled every second, then at 0.25–0.5 second intervals around navigation, loading and saving, with larger frames for labels. Times below are approximate. The recording shows a dark desktop session. Light and mobile results come from separate Chromium fixtures. The recording and frame extracts stayed local.

### Findings in playback order

| Video time | Page or component | Observation | Severity | Recommended correction | Fixed |
| --- | --- | --- | --- | --- | --- |
| 00:03–00:08 | Sign-in card | The app and Clerk repeat the sign-in heading with inconsistent brand casing. The form extends below the fold. | Low | Keep one visible heading, match the Clerk application name and reduce the duplicated introduction. | No |
| 00:09–00:12 | OAuth return and workspace | A white callback is followed by light, dark and light loading frames before dark mode settles. | Medium | Apply the stored theme before first paint on app-owned pages. Review the provider-hosted callback separately. | No |
| 00:10–00:13, 00:46–00:48, 02:27–02:28, 02:36–02:41, 03:09–03:11 | Workspace, notifications and settings loaders | Generic and page-specific skeletons replace each other. The sidebar disappears even when switching settings tabs. A mostly blank frame appears around 03:10. | Medium | Keep the authorized shell mounted within a workspace and stream the changing panel with one named loading state. | No |
| 00:13–00:18, 01:20 | Sidebar footer | The Next.js development indicator covers part of Collapse sidebar. | Low | Reposition the development indicator and verify the control in a release build. | No, development only |
| 00:13–00:18, 01:00–01:05, 01:37–01:43 | Dashboard overview and sharing | A numeric private result sits above an unavailable supported score. The PDF and Create link actions leave the shared output unclear. No export or publication was attempted. | Medium | Preview exactly what recipients will see, explain the evidence gap and retain all publication checks. | No |
| 00:19–00:29, 00:39–00:43, 03:21–03:25 | Contact | Two My Support Tickets links appear close together above the form. | Low | Retain one clear action and use the remaining space for tracking guidance. | No |
| 00:31, 00:34–00:35, 02:49–02:50, 03:14–03:16, 03:31–03:33 | Public header and page titles | Home loses top spacing and the sticky header obscures the Methodology title on entry. Fixtures also reproduced the overlap on Contact. | Medium | Offset route focus by the measured header height. | Yes |
| 00:34–00:38, 02:49–03:12, 03:14–03:16, 03:31–03:33 | Methodology account navigation | Home and Contact show Workspace. Methodology switches to Sign in. Following it at 03:07 shows an empty sign-in panel, then returns to the candidate dashboard without another OAuth prompt. | High | Resolve the shared header from Clerk and offer the existing role-aware Workspace link. | Yes, the incorrect entry into sign-in was removed |
| 00:43–00:44, 02:45–02:46, 03:26–03:28 | Ticket list and recruiter application | Tickets says Loading contact and support. Recruiter access says Loading your workspace. Both obscure the destination. | Low | Give each route a destination-specific loading label. | No |
| 00:53–00:55 | Score progression | Both decimal bar labels split across lines, making the scores hard to read. | Medium | Keep each value on one line, centered over its bar, and test narrow charts. | No |
| 01:10–01:26 | Evaluation setup | Step 8 displays Evaluation while the URL still specifies step=consent. | Low | Synchronize the step query with the displayed step and test refresh and Back. | No |
| 01:16–01:20 | Manual LeetCode stats | The form accepts 217 total with 120 easy, 80 medium and 11 hard, a subtotal of 211. | Medium | When all subtotals are supplied, flag the mismatch and explain any permitted unclassified problems. Keep partial entry optional. | No |
| 01:19–01:26 | Evaluation feedback | A success message confirms the save, yet the warning still asks for manual stats for a future evaluation. | Low | Distinguish the past collection failure from the saved fallback and state when the edit will apply. | No |
| 01:27–01:30 | Assessment history | The URL ends in #score-progression but the loaded dashboard stays at the overview with Dashboard highlighted. Review assessment reaches its breakdown at 01:31. | Medium | Scroll and focus the requested section once streamed results mount and reflect the fragment in navigation. | No |
| 01:56–01:59 | Linked accounts | GitHub is already connected, but Update link appears next to an empty handle field. | Low | Show the current handle or label the field as a replacement and require a changed value. | No |
| 02:13–02:17 | Profile | The previous page persists under a thin progress line, then a skeleton appears. Initials switch to a different avatar after the page renders. | Low | Give immediate destination feedback and reserve a consistent avatar with a matching fallback. | No |
| 02:28–02:34 | Notifications | Mark all as read remains available in an empty inbox and when there are no unread items. | Low | Disable it when the global unread count is known to be zero, independent of category filters. | No |
| 02:39–02:41 | Account security | The embedded Clerk panel adds a second account menu and repeated Security labels inside Settings. | Low | Clarify the provider-managed section and reduce duplicate navigation while keeping security controls accessible. | No |
| 02:54–03:05 | Methodology role weights | The role label touches the select border at desktop width. The four role choices update their weights correctly. | Low | Add a small horizontal gap or stack the label and control. | No |

The FAQ, ticket empty state, report form expansion, evidence disclosures, notification filters and recruiter application entry all rendered. The recording does not establish whether submitting a support ticket, publishing a profile, creating a link, exporting a PDF or completing a recruiter application succeeds. No changes were made to these flows.

### Reproduction and repair

At baseline `2e8745a`, the active-session Methodology fixture rendered a Sign in link. Three of the first six regression cases failed before the repair, covering active, unresolved and changed sessions. Chromium reproduced the sidebar issue for candidate, recruiter and admin. Methodology intentionally skips Clerk middleware to stay public and static. The old shared header defaulted its missing session prop to false. Clerk still had the session and redirected the mistaken sign-in visit.

The public header now uses the existing Clerk provider. Server-rendered pages retain their initial session hint while Clerk loads. Without a hint the header waits before displaying either account action. A deployment without Clerk shows the guest link without calling a provider hook. Workspace uses the existing server role and onboarding decisions. Shared profiles and scorecards use compact account links without notifications. Authentication and error screens retain their minimal header. Disabled speculative prefetch on authentication and workspace entry actions. No new session endpoint, token lookup, user fetch or cookie parsing was introduced. Middleware, authorization, publication rules, rate limits and database schema are unchanged.

### Verification

- Chromium exercised the real workspace sidebar, drawer, public header, Home, Contact and Methodology with local Clerk fixtures and synthetic workspace content. Tested guest, candidate, recruiter and admin at 320, 390, 1024 and 1440 px in dark and light themes, including direct entry with delayed session resolution. All 32 combinations passed the navigation checks. The candidate and recruiter links reached their respective dashboards, the admin returned to its workspace and guests reached sign-in. No signed-in Sign in flash or horizontal document overflow was observed.
- Before the scroll correction the Methodology heading started 26 px behind the header at 1440 px and 38 px behind it at 320 px. Rechecked these widths across both themes and all four sessions after the change. The 390 and 1024 px cases also cleared the header. Another 16 checks covered compact profile and scorecard layouts with fixture bodies at 320 and 1440 px in both themes, signed in and out. No account API or sign-in requests were observed on these shared layouts.
- Passed 37 focused tests in six files. Full suite passed **817 tests in 69 files, zero failures and zero skips** (18 contracts, 170 web, 316 API, 313 worker). All 809 prior tests remain, with eight new web cases. Typecheck, lint and format check passed. Verification used an isolated copy of the source and disposable loopback PostgreSQL and Redis, with a fresh Prisma client. No existing database was reset.
- The first production build process exited with signal 15. A complete rerun passed. The release server returned HTTP 200 for anonymous Methodology and its prerendered HTML included the content with neither account action while the session was unknown. `git diff --check` passed. PostgreSQL driver warnings about overlapping queries, Webpack cache serialization and Next.js ESLint plugin detection were observed during verification.
- Browser runs simulated Clerk, workspace content and notification responses on loopback. They did not exercise live OAuth or provider outages. The existing server role tests and middleware regression passed separately. No deployment or staging changes. The remaining usability findings are recommendations only. R1–R7 protections and release restrictions remain in place.

## Final UI polish · 19 December 2026

Checkpoint 1. Started from 817 passing tests. Rechecked all 17 open findings against the timestamped walkthrough and current source. Confirmed the effect-only theme setup, per-page shell mounts and generic fallbacks, missing streamed hash handling, fixed-width chart labels, local-only step state, unchecked optional totals, stale collection copy, duplicate actions and missing global count guard. The public scorecard uses supported evidence and can show an unavailable result. Changing a platform handle clears saved stats and verification. The prior header and focus corrections remain in place.

Checkpoint 2. Implemented the common authenticated layout and destination loaders, pre-paint theme selection, history focus, supported preview, manual-entry checks and the remaining component corrections. Kept recruiter access in a sibling route group so its invitation-aware authentication and return URL run independently. Web tests passed 181 cases before adding specific global inbox checks. Chromium confirmed delayed history focus, theme stability, shell continuity and wizard history at the two narrow widths. Continuing with wider layouts and repository validation.

Checkpoint 3. Compared the supported and private evidence paths. The worker filters ownership bindings for supported assessments, so the candidate report now provides platform names from that assessment for the preview. The mixed-evidence API regression checks this directly. The first isolated run lacked docs/validation/synthetic-v2.json. Restored the existing benchmark fixture in the copy and all 830 tests passed.

### Resolution of the 17 open findings

The original table above records the state at review time. These fixes supersede its open entries.

| # | Walkthrough | Before | Correction and evidence |
| --- | --- | --- | --- |
| 1 | 00:09–00:12 | Light frames on return | Apply the stored or system preference in the document head. Checked first render and reload against an opposite system preference. Provider pages remain external. |
| 2 | 00:10–00:13, 02:27–02:41 | Repeated shell replacement | Shared authenticated layout with page loaders and retained role checks. Chromium tracked shell identity across workspace navigation for three roles. |
| 3 | 01:00–01:05 | Unclear private and supported results | Preview the selected supported assessment including unavailable scores and verified platforms. Dashboard and mixed-evidence API assertions cover the distinction. |
| 4 | 00:53–00:55 | Split decimals | Keep values centered on a single line. Chromium measured a 15 px line for the recorded two-bar case. |
| 5 | 01:16–01:20 | 217 accepted with a complete breakdown of 211 | The LeetCode form checks complete sums and limits partial sums to the total. Five cases also check historical parsing and another platform. |
| 6 | 01:27–01:30 | Fragment left overview visible | Reveal, focus and select history when it mounts. A delayed dashboard placed it about 75 px from the viewport top. |
| 7 | 00:03–00:08 | Duplicate sign-in heading | Use Clerk's localized start heading with a DevRank fallback during loading or failure. Checked one heading with fixture Clerk. |
| 8 | 00:13–00:18 | Development badge over collapse | Position Next diagnostics at bottom right. |
| 9 | 00:19–00:29 | Duplicate ticket links | One tracking action verified in Contact. |
| 10 | 00:43–00:44, 02:45–02:46 | Generic route labels | Added specific loaders for tickets, recruiter access, developer setup and the support inbox. |
| 11 | 01:10–01:26 | URL stuck on consent | Sync step and history using existing step guards. Checked refresh, Back and Forward. |
| 12 | 01:19–01:26 | Warning persisted after saving | Mark each saved fallback and explain future use. Verified a corrected save in Chromium. |
| 13 | 01:56–01:59 | Empty field for a linked account | Identify the saved handle, explain replacement effects and disable blank or unchanged handles. Checked the disabled action. |
| 14 | 02:13–02:17 | Delayed feedback and avatar swap | Pending link status and a fixed avatar tile with initials on failure. Verified failed image fallback. |
| 15 | 02:28–02:34 | Read-all enabled at zero | Reuse the global unread count. Tests distinguish a filtered inbox from global zero. |
| 16 | 02:39–02:41 | Nested Security labels | Sign-in & devices opens Clerk account controls. Checked settings navigation with a fixture. |
| 17 | 02:54–03:05 | Label touching the role selector | Separate inline controls and preserve mobile stacking. Switched roles in both themes. |

### Changed files

The recruiter application moved from (workspace) to (application) under apps/web/app. Its URL is unchanged. The new directory includes the moved files and a new loader. Paths below are relative to the repository.

- `.` — PROGRESS.md
- `apps/api/src/services` — candidateReports.ts
- `apps/api/test` — recruiter.test.ts
- `apps/web/app/(application)/become-a-recruiter` — AcceptForm.tsx, ApplicationForm.test.tsx, ApplicationForm.tsx, Information.tsx, actions.ts, fields.ts, loading.tsx, page.test.tsx, page.tsx
- `apps/web/app/(workspace)/candidate/dashboard` — Dashboard.test.tsx, EvaluationHistory.tsx, ScoreTrend.tsx, ShareControls.tsx, page.tsx
- `apps/web/app/(workspace)/candidate` — layout.tsx
- `apps/web/app/(workspace)/candidate/onboarding` — Evaluation.tsx, PlatformSteps.tsx, Wizard.test.tsx, Wizard.tsx, forms.test.ts, forms.ts
- `apps/web/app/(workspace)/candidate/profile` — CandidateProfile.test.tsx
- `apps/web/app/(workspace)` — layout.tsx, loading.tsx (removed)
- `apps/web/app/(workspace)/notifications` — Inbox.tsx, page.tsx
- `apps/web/app/(workspace)/onboarding` — loading.tsx
- `apps/web/app/(workspace)/recruiter` — layout.tsx
- `apps/web/app/(workspace)/settings/[[...section]]` — SettingsFrame.tsx, page.tsx
- `apps/web/app/(workspace)/workspace/applications/[id]` — page.tsx
- `apps/web/app/(workspace)/workspace` — layout.tsx (removed)
- `apps/web/app/(workspace)/workspace/support` — loading.tsx
- `apps/web/app/contact` — page.tsx
- `apps/web/app/contact/tickets` — loading.tsx
- `apps/web/app` — layout.tsx
- `apps/web/components` — AuthScreen.tsx, RoleWeights.tsx
- `apps/web/components/nav` — WorkspaceShell.tsx, workspace-links.test.ts, workspace-links.ts
- `apps/web/components/notifications` — NotificationBell.test.tsx, NotificationBell.tsx
- `apps/web/components/profile` — ProfileAvatar.tsx, ProfileContent.tsx
- `apps/web/lib` — notifications.tsx, theme.tsx
- `apps/web` — next.config.ts
- `packages/contracts/src` — candidateReport.ts

### Verification checkpoint 4

- Passed 830 tests in 70 files with no skips or failures. The 817 baseline cases remain, plus 13 new web cases. Totals were 18 contracts, 183 web, 316 API and 313 worker. Typecheck, lint, format check, the isolated production build and git diff --check passed. Anonymous Methodology remained static and returned HTTP 200 with its heading. Existing warnings concerned overlapping PostgreSQL queries, Webpack cache serialization and Next.js ESLint plugin detection.
- Chromium passed 320, 375, 768 and 1440 px in light and dark themes for the candidate flow and recruiter and admin workspace navigation. No horizontal document overflow appeared in the checked views. At 1440 px the collapse control ended near x=172 and the development indicator started at x=1386. The sidebar collapsed on click. Delayed route fixtures showed all four destination messages. The loader check used visible status elements because streaming also produced hidden markup.
- Browser checks used synthetic content and local Clerk fixtures. Live OAuth, provider-hosted appearance, real account changes and publishing were outside the browser run. The existing security and publication checks, scoring weights, readiness thresholds and stored records were left intact. No deployment or migration. Stopped the temporary servers and removed the isolated copy, disposable PostgreSQL and Redis. No frames were needed. The recording and ZIP were unchanged and no changes were staged.

## 2026-12-23 — GitLab and HackerRank

DevRank now supports nine linked platforms. Setup, settings, worker dispatch, private reports, methodology, evidence freshness and recruiter skill attribution use the expanded capabilities. Existing role weights, thresholds and historical assessment rows remain unchanged.

- GitLab.com uses explicit linking and Clerk OAuth. Matching provider IDs bind public personal projects to current proof. Signed disconnects revoke proof. The worker collects public metadata, project history, language percentages and activity, then reuses the pinned scanner for tests, CI configuration, Docker, documentation and engineering signals. Exact Git trees count once across hosts. Diverged mirrors may count separately. Private projects, group projects, self-managed GitLab and GitLab AI code review are outside scope.
- GitLab project counts cannot establish individual commit authorship. GitLab alone leaves SDE, Frontend and Backend at Insufficient Data because they weight GitHub Activity. Full Stack can use GitLab projects subject to its existing requirements. Supported scores still require verified, attributable fetched inputs. Manual coding evidence stays private.
- HackerRank supports public profile links, private coding statistics, SQL badges, language skills and certifications. Only numeric coding evidence enters the exploratory formula. The documented enterprise API did not establish community collection or reliable OAuth proof. No scraping, certificate validation or automatic HackerRank verification.
- Before deployment, apply `20261223000000_gitlab_hackerrank` with Prisma migrate deploy and generate Prisma Client before building. See [setup](README.md#nine-supported-platforms), [architecture](docs/ARCHITECTURE.md#gitlab-and-hackerrank) and [ownership](docs/R2-PLATFORM-OWNERSHIP.md). Configure GitLab Application ID, Secret, redirect URI and `read_user` through Clerk. Keep signed user update webhooks active. No worker GitLab token or HackerRank key is needed.

### Verification

- Passed 847 tests in 71 files, including the 830 baseline and 17 additions. Totals were 18 contracts, 184 web, 323 API and 322 worker. Cases include identity matching, signed revocation, unlinking, cache reuse and invalidation, consent withdrawal, pagination, timeout, provider errors, duplicate trees and manual evidence isolation.
- Used disposable PostgreSQL 18 and Redis. Tested migration from empty and from the preceding schema with an existing user, which survived. No existing database was reset. Typecheck, lint, formatting, isolated production build and git diff --check passed. The first clean build lacked generated Prisma types during the web step. Generating Prisma Client before rerunning the build resolved it.
- Chromium checked account controls, the HackerRank dialog and methodology at 375, 820 and 1440 pixels in light and dark themes with synthetic data. No horizontal overflow. Tests used fixture transports, Clerk identities and locally signed webhook events. Live provider behavior, production OAuth setup and immediate upstream token revocation were not verified.
- Stopped temporary services and removed disposable data, test servers and isolated copies. No deployment, commit or push.

## 2026-12-23 — Independent integration audit

Traced all nine platforms from linking through ownership, collection and evaluation to settings, private reports and recruiter reads. The [capability matrix](docs/R2-PLATFORM-OWNERSHIP.md) distinguishes available proofs, metrics and manual entry.

### Findings and repairs

- Live GitLab.com anonymous REST project details omitted the owner field required by the collector. The previous fixture supplied it. The worker now checks the numeric user's personal listing, matching namespace and project identity, and explicit GraphQL fork status. Contradictory identity or missing fork data cannot qualify a repository. Repeated project or commit IDs invalidate a page sequence. Truncated trees mark coverage incomplete. Scoring rejects stale GitLab revisions from earlier attempts.
- A newer signed Clerk update can overtake an authenticated link request. The API now checks event ordering under the candidate lock. Partial provider fields no longer imply removal. A changed identity or explicit disconnect revokes proof. Active historical LeetCode challenges retain their expiry.
- Collection cache keys now include the consent revision. Regranting consent cannot reuse observations from the old grant. Successful automatic observations update sync timestamps without changing the account revision. The dashboard now includes GitLab project counts.
- The API rejects HackerRank-only claims on other platforms. Candidate controls explain certification limits, and recruiter filters exclude platforms without attributable metrics. Concurrent scoring returned one immutable result. Recruiter results omitted private claims and lost both score and derived skills on GitLab unlink.
- Four-role regression tests covered mirrors, failed collection, stale revisions, unverified accounts and maximum manual claims. Existing weights and thresholds are unchanged. GitLab-only repository evidence can meet the Full Stack baseline. SDE, Frontend and Backend still need GitHub activity. The synthetic validation report covered 12 base cases and 76 paired comparisons without human reference outcomes.

### Verification and release limits

- Passed 855 tests in 71 files. Contracts 18, web 184, API 325, worker 328. Typecheck, lint, formatting, production build with synthetic auth settings and git diff --check passed.
- Used disposable PostgreSQL 18 and Redis. Fresh Prisma migration deployment succeeded. A separate database received preceding migration SQL, seed data and a historical score before applying the enum migration. The score and version remained unchanged. No existing database was reset.
- Live anonymous GitLab checks covered two small listing pages, fork and non-fork responses and a scan with the listing restricted to one public project. The scan completed in 11 requests. Clerk identity and signed webhook tests used local fixtures. HackerRank review used provider documentation and manual fixtures. No live OAuth, HackerRank profile collection, certification validation or other provider calls were used for the test suite.
- Chromium rendered the actual components with synthetic data and stubbed actions at 375 and 1440 pixels in both themes. Checked linking, verification, settings, manual entry, dashboard, evidence drawer and recruiter discovery. No horizontal overflow. This did not exercise hosted authentication.
- Before release, validate the deployed Clerk GitLab connection, stable provider ID, signed disconnect and loss of recruiter access end to end. Confirm worker network access to both GitLab API endpoints. Upstream revocation depends on Clerk delivery. Diverged mirrors can count separately. No deployment, commit or push.

## 2026-12-23 — GitLab release follow-up

**Release remains on hold.** The matching web and API keys select a Clerk development instance. Its public environment returned HTTP 200 with no GitLab social connection advertised. Local settings lacked the API webhook secret and production origin allowlists. No controlled GitLab login, hosted webhook delivery or deployed worker environment was available. Follow the [controlled release checks](docs/GITLAB-RELEASE.md) to configure Clerk, authorize the account, compare IDs, exercise the deployed worker and verify withdrawal and reconnection in separate candidate and recruiter sessions. The existing [R7 gates](docs/R7-RELEASE.md) still apply.

### Live anonymous checks

- From this machine the worker transport reached GitLab.com REST and GraphQL without credentials. Both APIs agreed on a public project's ID, path and non-fork status. An issue-only project omitted both default branch and fork count and aborted the original scan. The collector now skips branchless projects while requiring the count for scannable projects.
- The final unfiltered public listing run used the worker collector and Redis-backed transport with a numeric ID obtained publicly. All 148 REST and 7 GraphQL requests returned 200. Six scans were complete, one was partial and the listing coverage flag was incomplete. This exercised public collection without establishing account ownership or writing a candidate assessment.

### Repairs and regression coverage

- Preserved and validated the pending GitLab identity, ownership, sync, cache and recruiter changes. A mismatched numeric identity stops before project requests or cache writes. A contradictory listing owner cannot supply evidence. Proof replacement clears the sync timestamp.
- Reproduced stale dashboard counts on signed disconnect and a reconnect arriving before the disconnect that left the original proof valid. The dashboard now separates current GitLab proof from exploratory observations. Explicit checks bind the Clerk external account ID separately from the numeric GitLab ID. A different connection invalidates the previous proof even for the same username and provider ID.
- Apply `20261223010000_gitlab_connection` and regenerate Prisma Client before rollout. The nullable column leaves historical records intact. Existing GitLab proofs have no trustworthy connection ID to backfill. Recheck them and obtain fresh evaluations before enabling external use.
- Clerk identity fixtures and locally signed Svix deliveries exercised real PostgreSQL proof changes and recruiter reads. Score, GitLab filtering and derived skills were withdrawn. Reconnection left withdrawn grants off. Explicit regrant did not republish the old assessment. Worker tests with fixture responses and Redis verified cache misses across proof renewal and consent regrant, plus no upstream requests under withdrawn consent. Old keys expire on their existing TTL.
- Git tree comparisons and tests covered identical content under different names, matching names and metrics with different trees, shared source with changed README and independent source edits. Diverged mirrors may count separately. There is insufficient evidence to merge by similarity without also merging independent projects. Scoring rules, thresholds and HackerRank restrictions are unchanged.

### Validation

- 871 tests passed in 72 files with no skips or failures. Contracts 18, web 184, API 335, worker 334. All original 855 cases remain. Typecheck, lint, formatting, diff checks, service configuration checks and production build passed. The build and configuration checks used synthetic settings in an isolated copy. Existing pg overlapping-query, Next ESLint plugin and Webpack serialization warnings remain.
- All 23 migrations deployed on fresh disposable PostgreSQL 18 with no Prisma schema drift. A separate upgrade from 22 migrations preserved a seeded proof and left its connection ID unset. No existing database was migrated. The synthetic scoring report matched `docs/validation/synthetic-v2.json` byte for byte across 12 base cases and 76 comparisons. The cache benchmark went from 55 to 10 requests. The 100-request concurrency benchmark produced one admission, four conflicts, 95 penalties and one execution.
- No live OAuth success is claimed. No credentials or dashboard settings changed. No deployment, commit or push.

## 2026-12-23 — Resumed GitLab development verification

- Resumed the working tree at `56431f0` with the preceding integration changes intact. All 23 migrations were current. Regenerated Prisma Client 7.10.1. The initial read found no active legacy GitLab proofs.
- Clerk development keys match across web and API. The public configuration advertises GitLab enabled for linking with authentication disabled. Keep **Account Linking Only**. The existing secret passed local webhook-only forwarding checks with a non-mutating probe (signed 200, modified 400). Hosted delivery requires separate evidence.
- Reproduced the green success notice on a nonmatching OAuth check. The UI now uses the ownership status shown by the account badge and emits a warning with next steps for an unverified result. Added two settings cases for verified and unverified outcomes.
- Local scope is limited to linking and ownership on the existing profile. The worker was stopped before authorization. No live collection, discovery, withdrawal, disconnect or cache experiment on personal data.
- Local validation passed 873 tests across 72 files (18 contracts, 186 web, 335 API, 334 worker). Typecheck, lint, format check and isolated production build passed. Validation used fresh disposable PostgreSQL and Redis, synthetic build credentials and no root environment files. Temporary validation databases stopped and removed.
- A new temporary HTTPS tunnel reached the loopback webhook-only forwarder after DNS propagation. Public /ready returned 404 and an unsigned webhook POST returned 400. No public access to the app or general API was required.
- At approximately 12:46 UTC on 23 December the updated endpoint received one signed Clerk delivery. A new receipt and matching current Clerk user update version were observed. The external connection existed in Clerk but its verification status was unverified with `oauth_identification_claimed`. No verified username or numeric GitLab user ID was available. DevRank correctly retained no active proof, sync or current GitLab evidence. This verifies signed update ingestion only. Ownership and revocation require separate successful flows.
- A masked local prompt and an exact read-only lookup confirmed a different Clerk account already owns the verified primary email and has an existing DevRank assessment history. No account identifiers, credentials or webhook bodies recorded here. Preserve both users and all sign-in methods. Confirm access to the intended historical account before any separately authorized link. Do not reassign the Clerk ID, move email addresses or rewrite assessments to bypass this conflict.
- Operator confirmed HTTP 200 on the live Clerk `user.updated` attempt and disabled the temporary development endpoint. Stopped the tunnel and webhook forwarder. Keep release on hold until verified ownership and the controlled collection, disconnect, cache and recruiter checks in the release guide pass.
- Access-only confirmation succeeded at approximately 12:55 UTC. A private browser sign-in using an existing method advanced the historical account's Clerk sign-in timestamp. The DevRank candidate dashboard returned HTTP 200. Read-only comparisons found the same external account IDs, platform-link count and assessment count afterward. No GitLab connection was added to this profile. No account merge, deletion, email transfer, sign-in method change or assessment migration was performed.

### Live ownership confirmed on the original profile

- After the access-only check, the operator independently authorized GitLab on the historical account and requested explicit DevRank ownership verification. At 13:01 UTC Clerk showed all three external providers verified. The GitLab username matched the DevRank handle and GitLab.com's public numeric user ID matched Clerk's provider user ID. The operator confirmed the success notice. A database read confirmed a current, unrevoked Clerk proof bound to the correct external connection ID and provider ID.
- Before and after the explicit check, the stored assessment rows, other platform links and consent records compared equal, and the evaluation run count was unchanged. No accounts were disconnected, deleted or merged. The separate profile's unverified attempt did not block ownership.
- The temporary endpoint was already disabled during the successful authorization. The earlier HTTP 200 proves live signed update ingestion on the initial attempt only. There was no disconnect trial. Linking did not trigger a new collection. No current GitLab snapshot, sync or repository evidence was expected at this stage. Automatic collection, cache renewal and recruiter withdrawal remain covered by automated tests but unverified end to end on a controlled live setup.
- Release remains on hold. Use separate controlled accounts for the outstanding release checks. No new production configuration, deployment, staging, commit or push. Temporary verification services were stopped and isolated runtime files removed. Existing services and data were preserved.

## 2026-12-30 — Evaluation recovery and appearance

- **Status** Completed locally. Provider-backed release checks remain open.
- **Evaluation** The API prioritizes the active reservation and reports worker availability for delayed runs. The worker checks the candidate lease before marking an unfinished run with a terminal queue job as failed. The wizard refreshes status on entry and after submission conflicts, ignores stale responses and respects retry deadlines. Previous assessments remain available.
- **Appearance** Midnight Bento and Misty Violet share control and surface styles. The home page previews the four role weight distributions using methodology data. The README links the architecture diagram in SVG and PNG.
- **Browser verification** One Chromium worker covered 37 routes and views with fixture identities at 390, 820 and 1440 px in both themes. The checks covered page headings, horizontal overflow and theme changes. At 390 px, axe checked contrast, button and link names, labels and ARIA values on applicable pages. A separate 320 px check covered keyboard navigation, focus restoration, theme persistence and all four weight selections.
- **Tests** 882 passed across 72 files (18 contracts, 191 web, 338 API and 335 worker). Typecheck passed. The first test run used the existing Redis port after the temporary instance failed to start. Both database-backed suites passed again with a dedicated Redis instance and all 23 migrations applied to fresh PostgreSQL.
- **Build and static checks** Production build, lint and formatting passed. The build used synthetic Clerk settings and one build worker. Next.js reported its existing ESLint plugin detection warning. Temporary services and the two remaining UI audit containers were stopped.
