# R1 Clerk synchronization

The webhook route uses raw, uncompressed request bytes before the application's
JSON parser. The installed Svix 2.11.1 verifier authenticates but returns undefined;
JSON parsing and schema validation therefore happen separately. Invalid UTF-8 is
rejected rather than re-encoded for signature verification.

Supported account updates require an authenticated `data.updated_at` or event
`timestamp`, and a delivery ID. A PostgreSQL subject advisory lock serializes
webhook transactions and sign-in synchronization. Delivery receipts, identity
changes, proof changes and ordering state commit together. Failed transactions
leave no receipt. Deleted subjects retain a permanent independent tombstone;
sign-in and subsequent updates cannot recreate them. Accounts bind only by Clerk
subject, never by email.

Clerk does not guarantee delivery order. See the
[Clerk delivery guidance](https://clerk.com/docs/guides/development/webhooks/overview).
The current conservative policy uses `data.updated_at`, falling back to event
`timestamp`, and uses the event timestamp to break equal object-version ties.
Older or equal version pairs are acknowledged without mutation. Equal version
pairs with different contents are ambiguous and require operator reconciliation;
this implementation does not guess using delivery time. Deletion is terminal even
when delivered late. Retain tombstones indefinitely. Receipt retention may be
bounded operationally only after considering the provider's replay window.

GitHub proof records distinguish `clerk` and `challenge`, store the stable provider
ID for new Clerk proofs, and retain `verifiedAt`. A profile-level disconnect flag
survives deletion of its platform account. Only explicit linking can clear it.
Omitted external account lists or listed identities with omitted proof fields are
partial observations, not removals. Authoritative removal revokes only Clerk
proof. Legacy rows have unknown proof source: no destructive backfill guesses at
how they were verified. Review/reverify those rows before depending on automatic
revocation of historical OAuth proofs. This is persisted metadata for subsequent
milestones, not an implementation of R2.

Platform changes update the account revision (the worker cache key includes its
updated timestamp); removal/replacement clears last-sync state. Historical snapshot
and score rows are untouched. Independent challenge proofs survive provider removal.

Credential rejection remains 401. Unknown provider failures, upstream rate limits
and unavailable verification keys fail closed as 503 with a sanitized message,
request ID and Retry-After. Web session failures do not redirect to sign-in on 503;
the web client retains API request IDs. Explicit return destinations are restricted
to local paths. No stale account fallback grants access during failure.

## Deployment steps (not executed on the user's database)

1. Back up and review the three additive migrations:
   `20261218040000_clerk_delivery_ordering` `20261218040100_github_proof`, and `20261218040200_clerk_event_tiebreaker`.
2. Run the repository's Prisma migrate deploy command against the intended target,
   then generate the client and deploy the matching API/worker/web code together.
3. Review unknown legacy proof sources; do not label them by matching email/handle.
4. Exercise signed Clerk updates/deletions, provider unlink and explicit relink in
   staging. Local synthetic tests are not proof of live Clerk delivery.

Fresh migration application and a populated baseline upgrade were exercised on
disposable PostgreSQL. The synthetic pre-existing user survived, and Prisma schema
diff reported no difference. No existing development database was migrated.
