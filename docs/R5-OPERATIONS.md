# R5 operation limits and recovery

## Deployment

Deploy the API, web and worker together. Regenerate Prisma and rebuild contracts before running the TypeScript scripts. No migration, backfill or seed is required for deployment. Use shared Redis for API limits. Keep provider credentials out of benchmarks. All figures below come from synthetic local fixtures on Node 22.22.1, PostgreSQL 18.7, Redis 8.0.5 and BullMQ 6.7.10.

### Request budgets

Each row has a separate Redis window. Set `LIMIT_<NAME>_PER_MINUTE` to a positive safe integer on every API replica and restart. For example, `LIMIT_CSV_PER_MINUTE=10`. The first request starts a 60-second window. The maximum is inclusive and rejected attempts do not extend it. Requests from concurrent tabs and sessions share the authenticated account's budget. A different target, job, filename, filter, share token or IP cannot reset that account's window.

| Name             | Default | Covered work                                                                            |
| ---------------- | ------: | --------------------------------------------------------------------------------------- |
| DISCOVERY        |      90 | Recruiter job list/detail, search, candidate detail and pipeline pages                  |
| COMPARISON       |      30 | Recruiter comparison                                                                    |
| CALIBRATION      |      12 | Cohort analysis                                                                         |
| HIRING_MUTATION  |      60 | Job creation, edits, closure, shortlist, stage changes and decisions                    |
| RECRUITER_WRITES |      20 | Existing application submission, withdrawal, review, invitation creation and acceptance |
| CSV              |      10 | Candidate and pipeline CSV combined                                                     |
| PERSONAL_EXPORT  |       3 | Existing account JSON download                                                          |
| PLATFORM_WRITE   |      40 | Link/update and manual metrics                                                          |
| CHALLENGE        |      20 | Ownership challenges                                                                    |
| VERIFY           |      15 | Token checks and GitHub cross-links combined                                            |
| RESUME_UPLOAD    |       8 | Upload after MIME and filename validation, before raw PDF parsing                       |
| RESUME_DOWNLOAD  |      30 | Owner and authorized recruiter downloads                                                |
| REPORT           |      60 | Candidate dashboard, report and evidence                                                |
| ASSESSMENT_PDF   |      10 | Report lookup and PDF generation                                                        |
| SHARE            |      12 | Scorecard publication                                                                   |
| PUBLIC_PROFILE   |     120 | Anonymous profile lookup per client address                                             |
| PUBLIC_SCORECARD |     120 | Anonymous scorecard lookup per client address                                           |

The larger interactive allowances accommodate browsing, setup and multiple tabs. Smaller limits cover fan-out queries, repeated provider checks, parsing and downloadable files, with room to retry. Review measured rejections before tuning. Keep consent withdrawals, unlinking, deletion and share revocation available. Existing professional profile, support and notification limits remain. Provider cooldowns, shared worker pacing, queue leases, recruiter authorization and evidence ownership checks continue independently.

The API returns 429 with `RATE_LIMITED`, an ISO `error.details.retryAt` and positive `Retry-After` seconds. Download proxies preserve retry guidance. A Redis failure on these protected operations returns 503 and `Retry-After: 5`. Redis reconnects automatically. A lost Redis dataset starts new windows. The API emits aggregate `operation_rejected` counts per operation every ten seconds when active and on orderly close. Sum deltas across processes. Abrupt termination can lose unflushed counts. No request, account, address, search or token fields are needed.

Collection admission and dead-letter replay retain PostgreSQL protections during Redis outages. The candidate lock serializes admission. An active run returns 409 until the configured rejection threshold, then a fixed penalty applies. Cooldown rejections also count. Defaults are five rejections within 60 seconds, a five-minute penalty and a 15-minute collection cooldown. Durable queue intent can be republished after Redis recovery.

### Public client address

By default Express uses the socket peer. Visitors sharing a web server will share that budget. For per-visitor limits, restrict Next.js to a verified ingress that **removes and replaces** `X-DevRank-Client-IP` from its trusted connection information on every request. Disallow direct access to Next.js. Only then enable `TRUST_EDGE_CLIENT_IP=1`. The server-side public pages and guest support action forward one validated IP as `X-Forwarded-For`. They ignore browser forwarding chains, lists, zone identifiers and invalid values.

On Express, set `TRUSTED_PROXY_ADDRESSES` to the exact web egress IPs or narrowly scoped exclusive proxy CIDRs. Any trusted API ingress must replace untrusted forwarding headers too. Unlisted direct peers cannot select their own bucket. Leave forwarding disabled and throttle at the edge if the trust boundary cannot be enforced. Missing client metadata falls back to the peer. NAT users can still share an address. Configure request body and connection limits at ingress because server-side API budgets cannot prevent ingress traffic or Next.js request buffering.

## Controlled queue checks

Use only a fresh disposable loopback PostgreSQL cluster and Redis instance. The benchmark upserts scoring rules. A loopback hostname alone does not establish isolation. The following example assumes dedicated ports, PostgreSQL initialized with the current OS owner, no local credentials, and a clean workspace without environment files. Supply the data directories reported by the disposable service launchers. Check that no other process uses the fixtures.

```bash
set -eu
export DATABASE_URL="postgresql://$USER@127.0.0.1:59431/r5_bench"
export REDIS_URL=redis://127.0.0.1:59432/4 GITHUB_TOKEN=''
test "$(psql "$DATABASE_URL" -Atc 'show data_directory')" = "${TEMP_PG_DIR:?}"
test "$(redis-cli -p 59432 --raw config get dir | tail -1)" = "${TEMP_REDIS_DIR:?}"
test "$(redis-cli -p 59432 -n 4 dbsize)" = 0
(cd apps/api && ../../node_modules/.bin/prisma migrate deploy)
npm run pretypecheck -w @devrank/api
npm run pretest
npm run benchmark -- concurrency
npm run benchmark -- cache
```

At `8dc1bf8` the 100-request barrier produced 1 admission, 4 conflicts and 95 penalties in 874 ms. The historical assertion expected 99 conflicts and stopped before worker startup. R5 uses the configured threshold, verifies the admitted run ID, active-run message, penalty code, message, persisted expiry and retry interval, and rejects unexpected responses. A separate API test sets the threshold to three and verifies two conflicts, then the penalty and unchanged deadline.

A clean run reached the same 1/4/95 split in 1,180 ms. Before worker startup there was one pending row and one waiting job with its derived ID. Queue events and BullMQ attempts recorded one start, one attempt and one completion. After explicit sweeps and a 15-second observation interval there was one completed job, one done run, one GitHub snapshot, one repository evidence record and one linked backend score of 0 with the insufficient-data flag false. No duplicate execution was observed. Separate integration tests exercise a lost job and Redis recovery. This finite workload provides no universal exactly-once guarantee.

Five candidates made 55 cold and 10 warm HTTP calls to the loopback stand-ins. GitHub went from 35 to 10, Codeforces from 15 to 0 and authorized LeetCode from 5 to 0. This is **81.82% fewer requests**. Elapsed times were 28,396 and 848 ms including pacing, storage and worker overhead. These timings cannot predict live latency. Scores and evidence availability matched. Only cache mode sets the harness cooldown to zero for the immediate repeat.

## Database measurements

The same disposable database held 300 discovery-consenting backend profiles, one recruiter and 2,299 done runs and scores. One profile held 2,000 timestamp-tied scores with a 1,400-character synthetic evidence payload. Measurements use three warm medians after one warm-up, local driver query counts including transaction commands and rounded wall milliseconds. The comparison probe measures the version-filtered database read through the first page, excluding score validation. Export timing includes serialization to a local sink and excludes network writes.

| Work                                             | Before                     | R5                                        |
| ------------------------------------------------ | -------------------------- | ----------------------------------------- |
| Comparison, first usable page                    | 2,000 rows, 1 query, 18 ms | 16 rows, 1 query, 5 ms                    |
| Personal JSON, 2,000 runs and scores             | 20 queries, 27 ms          | 66 queries, 52 ms                         |
| Blind discovery, first 20, no job or live proofs | 4 queries, 20 ms           | 4 queries, 17 ms                          |
| Stale-run lookup, 501 pending rows               | 501 rows, 1 query, 4.22 ms | 50 rows, 1 query, 2.75 ms per first sweep |

The discovery statement used the existing profile/role score index, small consent table scans and top-N sorts. PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` took 14.334 and 13.508 ms. The SQL is unchanged. The small timing difference does not justify an index. Recheck with representative eligible evidence and tenant sizes before changing the plan.

The worker continues in descending score time and ID order until a compatible snapshot or exhaustion. A regression places 48 tied malformed snapshots ahead of the valid one. The report reader retains its 20-item display and separate recorded-baseline lookup. Pathological histories can still require all pages. Reconciliation advances by ID each interval and wraps after the last page. Five warm medians on the extra 501-row fixture gave 28.28 ms and 11 queries for a complete cycle excluding Redis work and timer waits. This trades total recovery time for bounded work per interval.

Owner exports page growing collections and replies in a repeatable-read transaction, retain the allowlist and discard internal cursor IDs. They use 128-row pages and flush at about 16K characters with backpressure. A disconnect or transaction timeout can truncate a stream, so retry incomplete JSON. The transaction budget is 60 seconds. The 300-row regression verifies complete tied histories. Query counts increase with pages and ticket count. Peak heap and large concurrent downloads were not measured.

## Notification recovery

Each worker runs one poll at a time every ten seconds. Full recovery or delivery batches of 50 trigger another pass after yielding to the event loop, up to five batches or two seconds for starting new work. An in-flight transaction may finish later. Shutdown stops scheduling and joins current work. Recovery transfer remains atomic. Skip-locked claims, current recipient and preference checks, event uniqueness and exponential retry starting at 15 seconds remain in force.

The PostgreSQL fixture recovered 127 events in one poll instead of the former 50-row maximum. Two concurrent consumers recovered 101 more with 228 total notifications and zero recovery rows for the owner. Tests also cover a transient insert failure, retry after backoff, overlap prevention and shutdown. Structured `notification_delivery` logs report batches, claimed rows, recovered rows, retry attempts, failures, pending rows including recovery, retrying rows, recovery count and oldest pending milliseconds. Claims include suppressed deliveries. Backlog gauges exclude expired records and are shared across workers. Sample a single gauge value across replicas and sum per-poll counters. Monitor rising age together with retries and recovery count.
