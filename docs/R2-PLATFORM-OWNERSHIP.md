# R2 platform ownership and assessment eligibility

## Capability matrix

Setup reads the API capability registry before linking. The worker uses the
same registry when it dispatches collectors. Manual statistics are self-reported
even after the account owner completes a challenge.

| Platform      | Link a profile | Direct ownership                                                  | Automatic metrics         | Manual stats |
| ------------- | -------------- | ----------------------------------------------------------------- | ------------------------- | ------------ |
| GitHub        | Yes            | Clerk OAuth with stable GitHub ID, or a public bio/name challenge | GitHub REST               | Unavailable  |
| GitLab        | Yes            | Clerk OAuth with matching username and stable GitLab ID           | Public REST and GraphQL   | Unavailable  |
| HackerRank    | Yes            | Unavailable                                                       | Unavailable               | Private only |
| Codeforces    | Yes            | Public first/last name challenge                                  | Codeforces API            | Yes          |
| LeetCode      | Yes            | Unavailable for new proofs                                        | Authorized transport only | Yes          |
| Codewars      | Yes            | Public name challenge                                             | Unavailable               | Yes          |
| AtCoder       | Yes            | Public affiliation challenge                                      | Unavailable               | Yes          |
| GeeksforGeeks | Yes            | Unavailable                                                       | Unavailable               | Yes          |
| CodeChef      | Yes            | Unavailable                                                       | Unavailable               | Yes          |

GitLab requires explicit linking. Clerk must supply a verified external account ID, username and positive decimal GitLab provider ID. The provider ID identifies the GitLab user. The Clerk external account ID distinguishes successive connections to that user. A replacement connection invalidates the earlier proof even when the reconnect event arrives first. Legacy proofs lack a connection ID until an explicit recheck. See the [GitLab release checks](GITLAB-RELEASE.md). A signed account update that removes or changes that identity invalidates proof. Omitted fields on an existing provider entry do not imply a disconnect. Linking rejects identity data older than the latest processed Clerk update. Linking again after revocation requires a fresh proof and evaluation. Removing a DevRank link does not disconnect the sign-in provider. Subsequent webhook delivery cannot recreate a GitLab link. Provider-side changes take effect when Clerk observes and delivers them. DevRank cannot introspect an OAuth token held by Clerk.

A GitHub bio, website field, profile README or social link can record a
cross-reference to any linked coding profile. DevRank records when it observed
that reference. Direct ownership requires supported destination proof.
Challenges expire after 30 minutes and successful challenge proofs after 90
days. Clerk proofs depend on the stable provider ID and the R1 account lifecycle.
Account replacement, disconnect and proof renewal change which proof can support
an assessment. Only an active direct proof reserves a handle. Expired claims
release the reservation when another owner completes a supported proof. A
case-insensitive handle index and a stable provider ID index are the final exclusivity guards.

Recruiter platform filters cover providers that can contribute proof-bound automatic observations. Existing unexpired LeetCode challenge proofs remain eligible until expiry. DevRank cannot issue new LeetCode challenges. Codewars and AtCoder challenges verify ownership only. HackerRank badge, skill and certification fields are accepted only on HackerRank accounts and remain self-reported, even if a GitHub link points at the same handle.

### Authorized LeetCode transport

The default worker offers manual stats. Set both `LEETCODE_AUTHORIZED_ENDPOINT`
and `LEETCODE_AUTHORIZED_TOKEN` on workers only if the operator has provider
permission and an HTTPS GraphQL gateway provisioned for this workload. The
transport sends the existing `DevRankCodingEvidence` operation with a bearer
credential to that endpoint. It refuses redirects. The gateway also needs to
accept `query DevRankTransportCheck { __typename }` with the same credential and
return GraphQL data without errors. This check uses no candidate identifier and
runs at most once per minute per worker. It checks authorization and transport
response. The metrics operation can still encounter provider or field errors.

The API advertises authorized metrics only while the shared collection Redis
has current worker heartbeats and every registered worker reports availability.
An unavailable Redis connection, missing heartbeat, or mixed worker modes falls
back to manual setup. Keep workers consuming the same queue on matching versions
and configuration. Worker transport settings and credentials stay out of the
API response and logs. Live gateway behavior and provider permission remain
operator checks. Tests use synthetic responses.

## Owner and external assessments

Private assessment JSON, history and advisory feedback continue to use the
existing scoring formula and exploratory evidence. Ownership at capture,
source provenance and evidence coverage have separate fields. Legacy snapshots
with no recorded direct attribution show unknown ownership. The private JSON
download identifies withheld assessments as exploratory.

The worker records the specific evidence bindings for inputs under the
candidate/run lock. GitHub observation and repository identities must match the
proof's stable provider ID, including on warm collection cache reads. The
API checks the immutable attribution against the current account and proof
identity and the relevant consent. Discovery excludes withheld assessment
values before filtering, sorting and pagination. Comparison, verified skill
signals, pipeline evidence export and calibration use the same rule. Blind
references, shortlist operations and unrelated professional profile publishing
retain their own permissions. Public links recheck consent and ownership on
every read. An owner can still read a withheld assessment, and its assessment
PDF and new public share return an actionable conflict.

R2 exposes the existing score only if all assessment inputs can safely be
attributed. Manual inputs, deployment URLs or observations, and missing
attribution can withhold the entire external assessment, including skills and
readiness. A newly proven account never supplies attribution to an old score.
Direct proof remains bounded by the provider identity and verification lifecycle.
[R3 supported scoring](SCORING.md#supported-assessments-and-publication-formula-v3)
keeps these gates for historical assessments. New runs store a second result
using proof-bound fetched rows. Manual totals and URL probes stay private.
Existing links retain their original snapshot.

## Migration and operator recovery

In the deployment maintenance window, stop prior API and worker versions that
can create exclusive claims from references. Back up PostgreSQL and apply
`20261218050000_direct_platform_ownership` with the repository's Prisma deploy
command. Regenerate the Prisma client and release the matching API, worker and
web builds together. Re-enable the collection fleet and verify its reported
capabilities through connected-account setup.

The migration retains R1 Clerk proofs with a stable provider ID and active
destination challenges supported by a matching audit event for the owner,
account, platform and verification time. The audit timestamp must be within two
minutes of the stored proof time. Ambiguous, expired and one-sided legacy
claims lose exclusivity. Linked handles, submitted stats, assessment history,
audit rows and share records are preserved. Historical cross-link notifications
and pending delivery entries describe a reference after upgrade.

Candidates can renew ownership from Connected accounts and run a fresh
evaluation. A retained GitHub challenge from before stable provider IDs were
recorded can be replaced by disconnecting, relinking and completing a new
challenge or using a matching Clerk identity. Historical scores and expired or
withdrawn share links remain subject to the current gates. An old share with
unattributed evidence can show a withholding reason until the candidate creates
a new eligible score and share. Operators should use a forward fix or restore
the maintenance-window backup if a rollback is necessary. Returning to earlier
application code would re-enable the false-ownership path.
