# GitLab release checks

**Hold for controlled verification.** On 23 December 2026, development checks confirmed live GitLab OAuth, the public numeric ID and a matching DevRank ownership proof. A separate linking attempt confirmed signed Clerk update ingestion and HTTP 200. The temporary endpoint was disabled before the successful authorization. Deployed worker collection, disconnect delivery, cache renewal and recruiter withdrawal still require the controlled sequence below. Record environment, revision, times, statuses and counts only. Keep secrets, identities, payloads and account data out of release notes.

## Configure an isolated target

1. Use the intended Clerk instance, a candidate with a second sign-in method, a controlled GitLab.com user and a separate approved test recruiter. Use isolated PostgreSQL and Redis. Prepare two small, distinct public personal projects with default branches, substantive implementation, framework and API evidence. Avoid forks and starter templates. Use Full Stack and leave GitHub unlinked so only GitLab can supply repository evidence.
2. From the repository root, run `./node_modules/.bin/prisma migrate deploy --config apps/api/prisma.config.ts` then `./node_modules/.bin/prisma generate --config apps/api/prisma.config.ts`. Include `20261223010000_gitlab_connection`. On a fresh installation seed the rules as described in [setup](../README.md#local-setup). Build and deploy matching services. Before enabling external use, check for active legacy proofs with the query below. Have each affected candidate disconnect the DevRank link and link again, then evaluate again. The migration leaves existing assessments and proofs intact. A legacy proof cannot distinguish a replacement Clerk connection to the same GitLab user until rechecked.
3. In **Clerk Dashboard → SSO connections → Add connection → For all users → GitLab**, select **Account Linking Only** for this flow. A user already signed in with another method can add GitLab under Account → Connected accounts. Leave GitLab sign-in disabled. Development instances can use shared credentials. For production, select **Use custom credentials**. Copy Clerk's exact redirect URI. In [GitLab Applications](https://gitlab.com/-/user_settings/applications), add an application with that URI and `read_user`. Save, transfer the Application ID and Secret directly into Clerk and save the connection. See [Clerk's GitLab instructions](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/gitlab). The worker uses anonymous public APIs.
4. In **Clerk Dashboard → Webhooks**, add or check the HTTPS endpoint routed to Express at `/api/v1/webhooks/clerk`. Subscribe to `user.updated` and `user.deleted`. Preserve the raw uncompressed JSON body and `svix-id`, `svix-timestamp` and `svix-signature` headers. Put that endpoint's signing secret in the API secret manager as `CLERK_WEBHOOK_SECRET`. Restart the API. See [Clerk webhook setup](https://clerk.com/docs/guides/development/webhooks/syncing) and [R1 ordering](R1-CLERK-SYNCHRONIZATION.md).
5. Use the same instance's `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` at web build time and `CLERK_SECRET_KEY` on web and API. Set `CLERK_AUTHORIZED_PARTIES` on both to the exact HTTPS web origin and `API_URL` on web to the Express origin. Run `npm run check:config -- web`, `npm run check:config -- api` and `npm run check:config -- worker` in their respective production environments. Require `GET /ready` to return 200.

```sql
SELECT count(*) AS legacy_gitlab_proofs FROM "PlatformAccount"
WHERE platform = 'gitlab' AND "isVerified" AND "clerkExternalAccountId" IS NULL;
```

## Check worker egress

Run inside the deployed worker's network and runtime. Allow HTTPS to `gitlab.com` on port 443 for `/api/v4/` and `/api/graphql`. This probe checks both response bodies without credentials. Require a successful exit. A redirect, error, missing fork status or identity mismatch fails the check.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
async function get(path) {
  const r = await fetch('https://gitlab.com/api/' + path, {
    redirect: 'error', signal: AbortSignal.timeout(10000)
  });
  assert.equal(r.status, 200);
  return r.json();
}
const path = 'gitlab-org/gitlab';
const rest = await get('v4/projects/' + encodeURIComponent(path));
const query = '{project(fullPath:"gitlab-org/gitlab"){id fullPath isForked}}';
const graph = await get('graphql?query=' + encodeURIComponent(query));
assert.equal(rest.path_with_namespace, path);
assert.equal(rest.visibility, 'public');
assert.ok(Number.isSafeInteger(rest.id) && rest.id > 0);
assert.equal(graph.errors, undefined);
assert.equal(graph.data.project.id, 'gid://gitlab/Project/' + rest.id);
assert.equal(graph.data.project.fullPath, path);
assert.equal(graph.data.project.isForked, false);
console.log('GitLab REST and GraphQL agree');
JS
```

## Temporary development endpoint

Keep the API, worker and databases private. Route only POST requests for the exact Clerk webhook path through a loopback forwarder. Verify the public hostname resolves, an unrelated path returns 404 and an unsigned JSON POST is rejected. A registered tunnel connection alone does not establish reachability. Edit the existing development endpoint URL only after these checks. Preserve the existing subscriptions and signing secret. Disable the temporary endpoint in Clerk before retiring its URL. Check failed deliveries before any later replay.

For a personal account, stop after checking the GitLab identity and explicit ownership proof unless the owner approves further actions. A successful authenticated check can read Clerk directly even with webhook delivery unavailable. This does not verify revocation. Use the controlled accounts above for collection, discovery and withdrawal.

## Exercise the real connection

1. While signed in as the test candidate, open `/settings/security` and use Clerk's connected accounts control to add GitLab. Authorize the controlled account in GitLab. In the resulting Clerk user record or signed event, check the verified GitLab username, external account `id` and `provider_user_id`. Compare the latter to the public numeric `id` from `GET https://gitlab.com/api/v4/users?username=<URL-encoded-handle>`. Namespace ID, project ID and Clerk connection ID have distinct meanings. Stop if the verified username or IDs are unavailable.
2. At `/settings/connected-accounts`, link the matching handle or select **Check GitLab OAuth**. Confirm verified status. Grant data collection and recruiter discovery in `/settings/privacy`. Start an evaluation. Expect `POST /api/v1/candidate/collect` to return 202 and `GET /api/v1/candidate/status` to reach done. Linking alone does not enqueue collection. Check the dashboard and evidence drawer for both projects, pinned commits and GitLab provenance. Confirm a supported score, skills and a result under the recruiter's GitLab filter before testing withdrawal. An insufficient assessment cannot demonstrate removal of a published score.
3. Use the read-only query below with the controlled candidate profile ID and numeric GitLab user ID in a private psql session. Expect one verified row, ID match, a bound connection, no revocation, a sync timestamp, a current snapshot and at least two current repository records. Record only the pass/fail result.
4. Disconnect **in Clerk** at `/settings/security`. Leave the DevRank platform link and consent in place. Check Clerk delivery attempts for a real `user.updated` with the connection removed and HTTP 200. Match the delivery's `svix-id` to a `ClerkDelivery` receipt. Refresh both sessions and repeat the query. Require verification false, ownership ended, sync cleared and no current proof-bound evidence. The old dashboard counts, recruiter score, derived skills and GitLab filter hit must disappear. The profile may remain discoverable until discovery is withdrawn. Historical owner reports remain private. A test event or a DevRank unlink cannot establish live propagation.
5. Withdraw data collection and recruiter discovery in privacy settings. Reconnect the same account through Clerk. Before explicit DevRank rechecking, the proof must stay revoked. Recheck the link. Verify a new proof, no old current counts or assessment, both grants still off, collection denied (403) and recruiter detail unavailable (404). Regrant discovery and collection explicitly. Verify the old score and skills remain withheld before a new evaluation.
6. With `COLLECTION_CACHE_REPOSITORY_TTL_MS` greater than the time between runs, keep project heads unchanged and use normal refreshes within the cache TTL, respecting cooldown. Observe aggregate worker request counts by path class without logging URLs, tokens or bodies. The first new run must fetch blobs again for previously cached complete scans. A second unchanged run may reuse analysis while checking public identities, visibility, heads and fork status. Confirm the new snapshot and repository rows bind to the new proof and only a fresh qualifying result restores recruiter evidence. Old cache entries expire by TTL. Invalidation changes which keys are reachable.
7. Withdraw the test grants and remove the controlled links when finished. If delivery is missing or delayed, keep release on hold and inspect Clerk retries. Revoking authorization directly in GitLab depends on Clerk observing the change. DevRank cannot inspect Clerk's token.

```sql
\prompt 'Test candidate profile ID: ' profile
\prompt 'Expected numeric GitLab user ID: ' gitlab_id
SELECT a."isVerified", a."providerId" = :'gitlab_id' AS id_matches,
       a."clerkExternalAccountId" IS NOT NULL AS connection_bound,
       a."ownershipEndedAt" IS NOT NULL AS ended, a."lastSyncedAt",
       EXISTS (
         SELECT FROM "PlatformSnapshot" s
         WHERE s."candidateProfileId" = a."candidateProfileId" AND s.platform = 'gitlab'
           AND s."collectionMethod" = 'auto_fetched' AND a."isVerified"
           AND s."normalizedMetrics"->>'ownershipProofId' = a."proofId"
       ) AS current_snapshot,
       (SELECT count(*) FROM "RepositoryEvidence" r
         WHERE r."candidateProfileId" = a."candidateProfileId" AND a."isVerified"
           AND r."detectedSignals"#>>'{provenance,source}' = 'gitlab_rest'
           AND r."detectedSignals"->>'ownershipProofId' = a."proofId"
       ) AS bound_repositories
FROM "PlatformAccount" a WHERE a."candidateProfileId" = :'profile' AND a.platform = 'gitlab';
```

After disconnect, verify that the signed message reached the intended database. A receipt alone can include an ignored stale event. Check revocation and the live recruiter response too.

```sql
\prompt 'Disconnect svix-id: ' delivery
SELECT count(*) AS receipts FROM "ClerkDelivery" WHERE id = :'delivery';
```

## Troubleshooting the linking step

If the provider is missing from Developer platforms, open the embedded Clerk account page directly at `/settings/security`. Use **Connected accounts → Connect account → GitLab**. The **Check GitLab OAuth** button in DevRank reads the existing connection. It does not launch GitLab authorization.

A signed update may record an unverified external account. If Clerk returns [`oauth_identification_claimed`](https://clerk.com/docs/guides/development/errors/frontend-api), the OAuth email is already claimed by another user. Stop the ownership check. Confirm the intended sign-in and provider accounts privately. Leave existing accounts and grants intact. Use a controlled provider identity without the conflict for a new test or resolve the account issue through authorized support. A webhook replay cannot convert this response into verified ownership.

## Mirror boundary

The worker deduplicates exact root trees after ownership filtering. A GitHub copy takes precedence. Comparing Git's `write-tree` output with the GitLab reconstruction confirmed that a README edit changes the root even when the source subtree is identical. A change inside that subtree also changes the root. Shared boilerplate, ancestry, names, metrics or sampled files cannot prove that two independently developed projects are mirrors. Even a [GitLab mirror flag](https://docs.gitlab.com/api/projects/) alone cannot identify the corresponding GitHub repository. Diverged copies can still count twice. No similarity threshold or scoring change was introduced.
