import { readCollectionState } from "../src/collection/state";
import { checkBurst } from "./burstPolicy";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { QueueEvents } from "bullmq";
import express from "express";
import Redis from "ioredis";
import { seedScoringRules } from "../../api/prisma/seed";
import {
  configFromEnv,
  collectionJobId,
  collectionQueueName,
  createCollectionQueue,
} from "../../api/src/collection";
import { pool, prisma } from "../../api/src/db";
import { createRequireAuth } from "../../api/src/middleware/auth";
import { errorHandler } from "../../api/src/middleware/errorHandler";
import { requestId } from "../../api/src/middleware/requestId";
import { createCandidateRouter } from "../../api/src/routes/candidate";
import { createCollectionService } from "../../api/src/services/collection";
import { cacheConfigFromEnv } from "../src/collection/cache";
import { startCollectionWorker } from "../src/collection/queue";

const date = new Date().toISOString();
const source = Buffer.from(
  'import express from "express"; const app = express(); app.get("/api/tasks", (_req, res) => res.json([{id: 1}]));',
);
const blob = createHash("sha1")
  .update(`blob ${source.length}\0`)
  .update(source)
  .digest("hex");
const tree = "a".repeat(40);
const commit = "b".repeat(40);

function github(path: string, handle: string) {
  if (path === `/users/${handle}`)
    return {
      login: handle,
      name: null,
      public_repos: 1,
      followers: 2,
      following: 0,
      created_at: date,
    };
  if (path === `/users/${handle}/repos`)
    return [
      {
        id: Number(handle.slice(5)),
        name: "tasks",
        owner: { login: handle },
        size: 40,
        private: false,
        fork: false,
        language: "TypeScript",
        description: "Task API fixture",
        stargazers_count: 0,
        forks_count: 0,
        default_branch: "main",
        pushed_at: date,
      },
    ];
  if (path.endsWith("/languages")) return { TypeScript: 50 };
  if (path.endsWith("/commits"))
    return [{ sha: commit, commit: { author: { date } } }];
  if (path.endsWith("/commits/heads%2Fmain"))
    return { sha: commit, commit: { tree: { sha: tree } } };
  if (path.endsWith(`/git/trees/${tree}`))
    return {
      sha: tree,
      truncated: false,
      tree: [
        {
          path: "src/server.ts",
          mode: "100644",
          type: "blob",
          sha: blob,
          size: source.length,
        },
      ],
    };
  if (path.endsWith(`/git/blobs/${blob}`))
    return {
      sha: blob,
      size: source.length,
      encoding: "base64",
      content: source.toString("base64"),
    };
  throw Error(`Unexpected GitHub fixture endpoint ${path}`);
}

function coding(provider: string, path: string, handle: string) {
  if (provider === "codeforces") {
    assert(
      ["/api/user.info", "/api/user.rating", "/api/user.status"].includes(path),
    );
    return {
      status: "OK",
      result: path.endsWith("user.info")
        ? [{ handle, rating: 1600, registrationTimeSeconds: 1_700_000_000 }]
        : [],
    };
  }
  assert.equal(path, "/graphql/");
  return {
    data: {
      matchedUser: {
        username: handle,
        submitStatsGlobal: {
          acSubmissionNum: [
            { difficulty: "All", count: 12 },
            { difficulty: "Easy", count: 8 },
            { difficulty: "Medium", count: 3 },
            { difficulty: "Hard", count: 1 },
          ],
        },
        userCalendar: { streak: 1, totalActiveDays: 2 },
      },
      userContestRanking: {
        attendedContestsCount: 1,
        rating: 1480,
        globalRanking: 1000,
      },
      userContestRankingHistory: [],
    },
  };
}

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function close(server: Server) {
  return new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function main() {
  const mode = process.argv[2];
  assert(
    mode === "cache" || mode === "concurrency",
    "Select cache or concurrency",
  );
  const redisUrl = process.env.REDIS_URL;
  assert(
    redisUrl && process.env.DATABASE_URL,
    "Set DATABASE_URL and REDIS_URL for local audit services",
  );
  for (const url of [redisUrl, process.env.DATABASE_URL]) {
    assert(
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname),
      "Use dedicated local PostgreSQL and Redis instances",
    );
  }
  assert(
    !process.env.GITHUB_TOKEN?.trim(),
    "Unset GITHUB_TOKEN for local fixtures",
  );

  const prefix = `day30-${randomUUID()}`;
  const config = configFromEnv();
  if (mode === "cache") config.cooldownMs = 0;
  const cacheTtls = cacheConfigFromEnv();
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 0,
    connectTimeout: 2000,
    retryStrategy: () => null,
  });
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    connectTimeout: 2000,
    retryStrategy: () => null,
  });
  const queue = createCollectionQueue(redis, config, prefix);
  const events = new QueueEvents(collectionQueueName, { prefix, connection });
  const starts: string[] = [];
  const completions: string[] = [];
  const issues: unknown[] = [];
  events.on("active", ({ jobId }) => starts.push(jobId));
  events.on("completed", ({ jobId }) => completions.push(jobId));
  function recordIssue(error: unknown) {
    issues.push(error);
  }
  redis.on("error", recordIssue);
  connection.on("error", recordIssue);
  queue.on("error", recordIssue);
  events.on("error", recordIssue);

  const userIds: string[] = [];
  const requests: { provider: string; path: string }[] = [];
  const upstream = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const [, provider, ...segments] = url.pathname.split("/");
      const path = "/" + segments.join("/");
      requests.push({ provider, path });
      const handle =
        provider === "github"
          ? segments[1]
          : provider === "codeforces"
            ? (url.searchParams.get("handle") ??
              url.searchParams.get("handles") ??
              "")
            : await (async () => {
                const buffers: Buffer[] = [];
                for await (const chunk of req) buffers.push(chunk);
                return String(
                  JSON.parse(Buffer.concat(buffers).toString()).variables
                    .username,
                );
              })();
      assert.match(handle, /^audit[0-9]+$/);
      const data =
        provider === "github"
          ? github(path, handle)
          : coding(provider, path, handle);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(data));
    } catch (error) {
      issues.push(error);
      res.writeHead(500).end();
    }
  });

  const subjects = new Set<string>();
  const auth = createRequireAuth({
    async resolveToken(token) {
      assert(subjects.has(token));
      return { userId: token, email: null, name: null };
    },
  });
  let arrived = 0;
  const release = Promise.withResolvers<void>();
  const app = express();
  app.use(requestId, express.json());
  if (mode === "concurrency") {
    app.use("/api/v1/candidate/collect", (_req, _res, next) => {
      if (++arrived === 100) release.resolve();
      void release.promise.then(() => next(), next);
    });
  }
  const collection = createCollectionService({
    queuePrefix: prefix,
    redisUrl,
    config,
  });
  app.use(
    "/api/v1/candidate",
    createCandidateRouter(auth, undefined, collection),
  );
  app.use(errorHandler);
  const server = createServer(app);
  let worker: ReturnType<typeof startCollectionWorker> | undefined;

  try {
    await seedScoringRules(prisma);
    await queue.waitUntilReady();
    await events.waitUntilReady();
    const [origin, fixtureOrigin] = await Promise.all([
      listen(server),
      listen(upstream),
    ]);
    const candidateCount = mode === "cache" ? 5 : 1;
    const candidates: { subject: string; id: string }[] = [];
    for (let i = 1; i <= candidateCount; i++) {
      const subject = `${prefix}-${i}`;
      const handle = `audit${i}`;
      const user = await prisma.user.create({
        data: {
          clerkUserId: subject,
          candidateProfile: {
            create: {
              targetRole: "backend",
              consents: {
                create: {
                  purpose: "data_collection",
                  granted: true,
                  policyVersion: "1",
                },
              },
              platformAccounts: {
                create: [
                  { platform: "github", handle },
                  ...(mode === "cache"
                    ? [
                        { platform: "codeforces" as const, handle },
                        { platform: "leetcode" as const, handle },
                      ]
                    : []),
                ],
              },
            },
          },
        },
        include: { candidateProfile: true },
      });
      userIds.push(user.id);
      subjects.add(subject);
      candidates.push({ subject, id: user.candidateProfile!.id });
    }

    const transport =
      (provider: string): typeof fetch =>
      (url, init) => {
        const { pathname, search } = new URL(String(url));
        return fetch(`${fixtureOrigin}/${provider}${pathname}${search}`, {
          ...init,
          headers: { "Content-Type": "application/json" },
        });
      };
    async function startWorker() {
      worker = startCollectionWorker({
        client: prisma,
        queue,
        connection,
        control: redis,
        config,
        cacheTtls,
        transports: {
          github: transport("github"),
          codeforces: transport("codeforces"),
          authorizedLeetCode: transport("leetcode"),
        },
        onError: (code) => issues.push(code),
      });
      await worker.worker.waitUntilReady();
    }
    async function submit(subject: string) {
      const response = await fetch(`${origin}/api/v1/candidate/collect`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${subject}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        signal: AbortSignal.timeout(20_000),
      });
      return {
        retry: response.headers.get("retry-after"),
        status: response.status,
        body: await response.json(),
      };
    }
    async function finished(id: string) {
      const job = await queue.getJob(collectionJobId(id));
      assert(job);
      await job.waitUntilFinished(events, 40_000);
      const run = await prisma.collectionRun.findUniqueOrThrow({
        where: { id },
        include: {
          platformSnapshots: true,
          repositoryEvidences: true,
          candidateScores: true,
        },
      });
      assert.equal(run.status, "done");
      assert.equal(run.candidateScores.length, 1);
      assert.equal(
        readCollectionState(run.metadata, run.status).state.scoreId,
        run.candidateScores[0].id,
      );
      assert.equal(
        run.candidateScores[0].candidateProfileId,
        run.candidateProfileId,
      );
      assert.equal(run.repositoryEvidences.length, 1);
      assert.equal(run.platformSnapshots.length, mode === "cache" ? 3 : 1);
      return run;
    }

    if (mode === "cache") {
      await startWorker();
      async function pass() {
        const offset = requests.length;
        const start = performance.now();
        const scores = [];
        for (const candidate of candidates) {
          const result = await submit(candidate.subject);
          assert.equal(result.status, 202, JSON.stringify(result.body));
          const run = await finished(result.body.data.id);
          const [score] = run.candidateScores;
          scores.push({
            overall: score.overallScore,
            trust: score.dataTrustScore,
            evidence: run.platformSnapshots.map((item) => item.platform).sort(),
          });
        }
        const calls = requests.slice(offset);
        const counts = Object.fromEntries(
          ["github", "codeforces", "leetcode"].map((provider) => [
            provider,
            calls.filter((call) => call.provider === provider).length,
          ]),
        );
        return {
          calls: calls.length,
          counts,
          paths: calls,
          elapsedMs: Math.round(performance.now() - start),
          scores,
        };
      }
      const cold = await pass();
      const warm = await pass();
      assert(cold.calls > 0);
      assert.deepEqual(warm.scores, cold.scores);
      assert.deepEqual(issues, []);
      const reductionPercent = ((cold.calls - warm.calls) / cold.calls) * 100;
      console.log(
        JSON.stringify(
          {
            benchmark: "A",
            candidateCount,
            cacheTtls,
            cold,
            warm,
            reductionPercent,
          },
          null,
          2,
        ),
      );
      if (reductionPercent < 80) process.exitCode = 1;
    } else {
      const [candidate] = candidates;
      const start = performance.now();
      const responses = await Promise.all(
        Array.from({ length: 100 }, () => submit(candidate.subject)),
      );
      const burstMs = Math.round(performance.now() - start);
      const counts: Record<number, number> = {};
      for (const { status } of responses)
        counts[status] = (counts[status] ?? 0) + 1;
      const runs = await prisma.collectionRun.findMany({
        where: { candidateProfileId: candidate.id },
      });
      const queued = await queue.getJobs([
        "waiting",
        "delayed",
        "active",
        "completed",
        "failed",
      ]);
      const results = {
        benchmark: "B",
        arrived,
        counts,
        burstMs,
        persistedRuns: runs.length,
        queuedJobs: queued.length,
        duplicateJobs: Math.max(0, queued.length - 1),
      };
      console.log(JSON.stringify(results));
      assert.equal(arrived, 100);

      assert.equal(runs.length, 1);
      assert.equal(runs[0].status, "pending");
      assert.equal(await queued[0]?.getState(), "waiting");
      const state = await prisma.collectionTriggerAbuse.findUniqueOrThrow({
        where: { candidateProfileId: candidate.id },
      });
      assert.equal(
        state.rejectedCount,
        Math.min(99, config.abuseMaxRejections),
      );
      checkBurst(
        responses,
        runs[0].id,
        config.abuseMaxRejections,
        state.penaltyUntil,
        config.abusePenaltyMs,
      );
      assert.deepEqual(
        queued.map((job) => job.id),
        [collectionJobId(runs[0].id)],
      );
      await startWorker();
      await finished(runs[0].id);
      await worker!.reconcileInterruptedRuns();
      await delay(config.stalledIntervalMs + 100);
      await worker!.reconcileInterruptedRuns();
      const result = await finished(runs[0].id);
      assert.equal(result.candidateScores[0].overallScore, 0);
      assert.equal(result.candidateScores[0].isInsufficientData, false);
      assert.equal(result.candidateScores[0].role, "backend");
      assert.equal(result.platformSnapshots[0].platform, "github");

      const remaining = await queue.getJobs([
        "waiting",
        "delayed",
        "active",
        "completed",
        "failed",
      ]);
      console.log(
        JSON.stringify({
          ...results,
          starts: starts.length,
          attemptsStarted: remaining[0]?.attemptsStarted,
          scores: result.candidateScores.length,
          score: result.candidateScores[0].overallScore,
          snapshots: result.platformSnapshots.length,
          repositories: result.repositoryEvidences.length,
          completions: completions.length,
          duplicateExecutions: Math.max(0, starts.length - 1),
          finalQueueJobs: remaining.length,
          finalPersistedRuns: await prisma.collectionRun.count({
            where: { candidateProfileId: candidate.id },
          }),
        }),
      );
      assert.deepEqual(issues, []);
      assert.equal(await remaining[0]?.getState(), "completed");
      assert.equal(remaining[0]?.attemptsStarted, 1);
      assert.deepEqual(starts, [queued[0].id]);
      assert.deepEqual(completions, starts);
      assert.deepEqual(
        remaining.map((job) => job.id),
        starts,
      );
      assert.equal(
        await prisma.collectionRun.count({
          where: { candidateProfileId: candidate.id },
        }),
        1,
      );
    }
  } finally {
    release.reject(new Error("Benchmark closed"));
    // The concurrency gate might never have been used if setup failed.
    void release.promise.catch(() => {});
    try {
      await worker?.close();
      if (server.listening) await close(server);
      if (upstream.listening) await close(upstream);
      await events.close();
      if (redis.status === "ready") {
        await queue.obliterate({ force: true });
        for await (const keys of redis.scanStream({ match: `${prefix}:*` })) {
          if (keys.length) await redis.del(...keys);
        }
      }
      if (userIds.length) {
        await prisma.auditLog.deleteMany({
          where: { actorUserId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      connection.disconnect();
      redis.disconnect();
      await queue.close();
      await prisma.$disconnect();
      await pool.end();
    }
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
