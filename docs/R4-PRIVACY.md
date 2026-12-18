# R4 privacy and recruiter workflows

## Conversion and recovery

Accepting a verified invitation replaces developer access with the recruiter role. The API locks the account and profile in that order. In the acceptance transaction it withdraws the six permissions, removes the scorecard link and public profile address, turns off open-to-work and automatic GitHub linking, fails unfinished collection runs and creates the recruiter profile. A failed transaction preserves the original state. Existing assessments, resume, platform data and pipeline history remain private. The original job's recruiter loses access to the entry.

Converted owners can use **Settings → Data management** to export personal data, delete their developer history separately or request account deletion. The profile deletion exception requires the signed-in owner's conversion audit record. Profile deletion cascades to assessments, resume, platform records and pipeline entries. It leaves the recruiter account, support history and separate audit records in place. Other developer operations remain candidate-only.

A verified primary email change or loss of verification cancels outstanding application-linked invitations and applications during identity synchronization. The applicant can submit a fresh declaration for administrator review. An applicant can also cancel a pending or approved application at `POST /api/v1/recruiter-applications/:id/cancel`. Cancellation uses the inactive Rejected database state with no review timestamp and returns `cancelled: true`. Staff decisions always have a review timestamp. The admin Rejected filter includes cancellations. No email transfer or token reuse is permitted. For an expired or revoked invitation on a still-approved application, an administrator can issue a replacement on its detail page. Legacy unlinked invitations retain their original verified-email constraint.

## Consent and collection

The API owns version 1.0.0. Grant requests must include the version that accompanied the displayed purpose. A missing or stale version returns 409. Reload and review the displayed terms before granting. Withdrawal needs no version. An invalid batch rolls back together, so submit withdrawals separately from stale grants. Existing grants, including historical version labels, remain effective under the unchanged purposes. The latest record for each purpose wins.

Copy corrections that preserve meaning do not require renewal. Before broadening processing, recipients, sources, retention, contact or publication scope, the owner must identify affected purposes, version the displayed policy, invalidate the affected grants and require fresh opt-in. Changing the constant alone only protects new submissions. R4 performs no retrospective grant changes.

Withdrawal of collection consent stops unfinished runs. Restoring consent permits a new eligible run. A queued job may still be delivered and a request in flight may finish. The worker checks the role, target, grant and run state at checkpoints and under the profile lock before committing evidence, scores and feedback. Existing R2 proof and R3 publication checks still apply.

## Deletion and retention

Support requests initiate review. The terminal signed Clerk deletion event performs database cleanup in the R1 transaction. Retries are safe. Owned support tickets and all replies are removed, including names, addresses, subjects, free text, submission digests and assessment references. The account cascade removes profile data, applications, linked invitations, owned jobs, resumes, pipeline text, notification preferences and the owner's inbox, outbox and recovery records. Staff notifications referencing the deleted tickets and applications are removed as well. Account and related audit records are removed for the tracked entities in `accountDeletion.ts`. The completion event stores a generated event ID, time, action and constant User/removed fields with no actor, subject or metadata.

| Category                                | Current handling                                                                                                                                                                                             | Owner decision                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Terminal Clerk state                    | New tombstones use a deterministic SHA-256 subject digest plus event ordering data. Treat it as pseudonymous. Keep indefinitely to prevent recreation. Readers also check legacy raw keys.                   | Establish compatible rollback and restore procedures before changing retention.                                       |
| Delivery receipts and operational audit | Delivery IDs, completion records and unrelated operational history have no automatic expiry here. Unlinked legacy invitations and historical orphan records are outside the account cascade.                 | Set receipt and audit lifetimes after replay review. Review historical records separately.                            |
| Support                                 | Guest tickets and previously orphaned tickets cannot safely be attributed by email. Other people's tickets can contain third-party text. No time-based purge is enabled for those or active-account tickets. | **Pending** — approve retention periods and identity checks for manual requests.                                      |
| Notifications and caches                | Remaining notifications follow the existing 90-day policy. Redis cache, queue and rate-limit entries follow their configured expiry and removal settings.                                                    | Verify actual deployment settings.                                                                                    |
| Copies outside the active database      | Personal exports are generated on demand. Downloaded copies, browser drafts, provider data, proxy logs, backups and replicas are outside the deletion transaction.                                           | **Pending** — approve backup, log and external retention windows. Ensure restored data receives subsequent deletions. |

Do not log request bodies, URL query strings, tokens, support text or addresses. Keep request correlation IDs opaque. Check ingress, provider and backup policies separately. No production cleanup or historical backfill accompanies this release.

## Hiring decisions

- Skill suggestions share the repository signal mapping used by discovery. Known aliases normalize on job writes and matching. Missing evidence and other requirements need human review.
- A matching role and any minimum published score are mandatory for new admission. An absent, withheld or insufficient score cannot satisfy a configured floor, including zero. R3 supported scores apply to comparison and shortlist checks as well as search. Search filters narrow results. Experience and experimental readiness are preferences. Include exceptions to review mismatches. A manual shortlist must explicitly set `overridePreferences` for mismatches and records the reason categories in the audit log.
- Existing entries keep their original job and score pin across role changes. The pipeline indicates changed targeting and whether the pin remains eligible. Discovery withdrawal or conversion hides the entry. Blind references and restrictions still apply.
- Send the displayed `updatedAt` as `expectedUpdatedAt` for private notes, rating or interview feedback, including in decision requests. The job lock serializes checks and each write advances the timestamp. A 409 leaves the draft in the tab. Copy it before reloading and reconciling.

## Review and disclosure

In the assessment breakdown, select the component and describe the suspected error. The API verifies the signed-in owner, completed snapshot and component. Staff should reply with the resolution before setting the ticket to Resolved. The ticket does not change the assessment.

Personal JSON includes `candidateProfile.sharingActivity` with only action and time for recorded named disclosures. The API records a sent resume response, a detail response containing contact email or membership in a generated CSV after a successful HTTP finish. This is a best-effort record from rollout onward. A process or audit write failure can leave gaps. Delivery to the browser, opening and saving a file cannot be confirmed. Blind reviews, searches, notes, recruiter identities and other candidates are excluded.

## Operator rollout

R4 adds no migration or seed. Regenerate the Prisma client against the existing R1–R3 schema, build contracts, and coordinate web, API and worker replacement. Drain old workers and replace all identity and webhook readers before resuming traffic. Older readers cannot recognize the hashed tombstones. Do not roll back to raw-only readers after new deletion events. Refresh open clients for the version and revision fields. Verify signed webhook delivery, identity changes, support resolution and account lifecycle with isolated provider test accounts. Review legacy converted accounts and orphaned records under an approved cleanup plan.
