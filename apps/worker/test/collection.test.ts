import { pendingCollectionPipeline } from "@devrank/api/collection";
import { createHash, randomUUID } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { CodeAnalysisReportSchema } from "@devrank/contracts";
import { QueueEvents, Worker } from "bullmq";
import { setTimeout as delay } from "node:timers/promises";
import Redis from "ioredis";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { seedDatabase } from "../../api/prisma/seed";
import { pool, prisma } from "../../api/src/db";
import { createCodeAnalysis } from "../src/code-analysis/review";
import { digest, type EvidenceCacheTtls } from "../src/collection/cache";
import {
  collectionConfig,
  type CollectionConfig,
} from "../src/collection/config";
import type { CollectionTransports } from "../src/collection/evidence";
import {
  createCollectionQueue,
  enqueueCollectionRun,
  startCollectionWorker,
} from "../src/collection/queue";
import { readCollectionState } from "../src/collection/state";
import { createCollectionTransport } from "../src/collection/transport";
import type { Prisma } from "../src/prisma";
import { createOpenAIFeedback } from "../src/scoring/openAIFeedback";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:56379";
const date = "2026-11-28T12:00:00.000Z";
const createdUsers: string[] = [];

const cleanups: (() => Promise<void>)[] = [];
beforeAll(async () => seedDatabase(prisma));
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
afterAll(async () => {
  try {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
});

async function setup(
  transports: CollectionTransports = {},
  settings: Partial<CollectionConfig> = {},
  cacheTtls?: EvidenceCacheTtls,
) {
  const config = collectionConfig.parse({
    cooldownMs: 0,
    lockMs: 600,
    stalledIntervalMs: 150,
    backoffMs: 50,
    maxBackoffMs: 100,
    ...settings,
  });
  const prefix = `day18-${randomUUID()}`;
  const producer = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  const queue = createCollectionQueue(producer, config, prefix);
  cleanups.push(async () => {
    try {
      await queue.obliterate({ force: true });
      const keys = await producer.keys(`${prefix}:*`);
      if (keys.length) await producer.del(...keys);
    } finally {
      await queue.close();
      producer.disconnect();
    }
  });
  async function start(
    overrides: CollectionTransports = transports,
    cacheUrl?: string,
    openAI?: ReturnType<typeof createOpenAIFeedback>,
    codeAnalysis?: ReturnType<typeof createCodeAnalysis>,
  ) {
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const control = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      commandTimeout: 200,
    });
    const onError = vi.fn();
    const cacheRedis = cacheUrl
      ? new Redis(cacheUrl, {
          enableOfflineQueue: false,
          maxRetriesPerRequest: 0,
          commandTimeout: 50,
          retryStrategy: () => null,
        })
      : undefined;
    cacheRedis?.on("error", () => {});
    const runtime = startCollectionWorker({
      client: prisma,
      queue,
      connection,
      control,
      cacheRedis,
      cacheTtls,
      config,
      transports: overrides,
      openAI,
      codeAnalysis,
      onError,
    });
    cleanups.push(async () => {
      try {
        await runtime.close();
      } finally {
        connection.disconnect();
        control.disconnect();
        cacheRedis?.disconnect();
      }
    });
    await runtime.worker.waitUntilReady();
    return {
      ...runtime,
      onError,
      async crash() {
        await runtime.worker.close(true);
        connection.disconnect();
        control.disconnect();
      },
    };
  }
  await queue.waitUntilReady();
  return {
    config,
    queue,
    start,
    redis: producer,
    cacheKeys: (kind: keyof EvidenceCacheTtls) =>
      producer.keys(`${prefix}:candidate-collection:evidence:${kind}:*`),
    rateKey: (platform: string) =>
      `${prefix}:candidate-collection:rate:${platform}`,
    enqueue: (id: string) => enqueueCollectionRun(prisma, queue, id),
    async expireAbandonedLocks(jobId: string, candidateId: string) {
      // Advance the two Redis lease expirations after closing their owner.
      // BullMQ still detects the stalled active job and applies its retry policy.
      const owner = digest(candidateId);
      const result = await producer
        .multi()
        .pexpire(queue.toKey(jobId + ":lock"), 0)
        .pexpire(queue.toKey("candidate:" + owner), 0)
        .exec();
      expect(result).toEqual([
        [null, 1],
        [null, 1],
      ]);
    },
  };
}

async function candidate(
  options: {
    platformAccounts?: Prisma.PlatformAccountCreateWithoutCandidateProfileInput[];
    deploymentUrls?: string[];
    granted?: boolean;
    notifications?: boolean;
  } = {},
) {
  const user = await prisma.user.create({
    data: {
      clerkUserId: `day18-${randomUUID()}`,
      ...(options.notifications && {
        notificationPreferences: {
          create: { evaluationCompleted: true, evaluationFailed: true },
        },
      }),
      candidateProfile: {
        create: {
          targetRole: "sde",
          deploymentUrls: options.deploymentUrls ?? [],
          consents: {
            create: {
              purpose: "data_collection",
              granted: options.granted ?? true,
              policyVersion: "1",
            },
          },
          platformAccounts: { create: options.platformAccounts ?? [] },
        },
      },
    },
    include: { candidateProfile: true },
  });
  createdUsers.push(user.id);
  return user.candidateProfile!.id;
}

function createRun(candidateProfileId: string, forceRefresh?: boolean) {
  return prisma.collectionRun.create({
    data: {
      candidateProfileId,
      ...(forceRefresh && { metadata: { forceRefresh } }),
    },
  });
}

async function status(id: string) {
  const run = await prisma.collectionRun.findUniqueOrThrow({ where: { id } });
  return { run, state: readCollectionState(run.metadata, run.status).state };
}

async function terminal(id: string, expected: "done" | "failed" = "done") {
  return vi.waitFor(
    async () => {
      const snapshot = await status(id);
      expect(snapshot.run.status).toBe(expected);
      return snapshot;
    },
    { timeout: 10_000, interval: 25 },
  );
}

const githubAccount = { platform: "github", handle: "dev" } as const;
const githubProfile = {
  login: "dev",
  name: null,
  public_repos: 1,
  followers: 0,
  following: 0,
  created_at: date,
};

function githubProject(
  options: {
    commitAvailable?: boolean;
    currentCommit?: () => string;
    isPrivate?: () => boolean;
    secret?: string;
    providerId?: () => number;
  } = {},
) {
  const source = Buffer.from(
    `import express from "express"; const app = express(); app.get("/api/tasks", (req, res) => res.json([{id: 1}])); // ${options.secret ?? ""}`,
  );
  const sha = createHash("sha1")
    .update(`blob ${source.length}\0`)
    .update(source)
    .digest("hex");
  const treeSha = "a".repeat(40);
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === "/users/dev")
      return Response.json({
        ...githubProfile,
        id: options.providerId?.(),
        name: options.secret ?? null,
      });
    if (path === "/users/dev/repos")
      return Response.json([
        {
          id: 1,
          name: "project",
          owner: { login: "dev", id: options.providerId?.() },
          size: 40,
          private: options.isPrivate?.() ?? false,
          fork: false,
          description: options.secret ?? "Project",
          language: "TypeScript",
          stargazers_count: 0,
          forks_count: 0,
          default_branch: "main",
          pushed_at: date,
        },
      ]);
    if (path.endsWith("/languages")) return Response.json({ TypeScript: 50 });
    // The technical scan can still succeed when authored commit metadata is unavailable.
    if (path.endsWith("/commits"))
      return options.commitAvailable
        ? Response.json([{ sha: "b".repeat(40), commit: { author: { date } } }])
        : new Response(null, { status: 404 });
    if (path.includes("/commits/"))
      return Response.json({
        sha: options.currentCommit?.() ?? "b".repeat(40),
        commit: { tree: { sha: treeSha } },
      });
    if (path.includes("/git/trees/"))
      return Response.json({
        sha: treeSha,
        truncated: false,
        tree: [
          {
            path: "src/server.ts",
            mode: "100644",
            type: "blob",
            sha,
            size: source.length,
          },
        ],
      });
    if (path.includes("/git/blobs/"))
      return Response.json({
        sha,
        size: source.length,
        encoding: "base64",
        content: source.toString("base64"),
      });
    throw new Error("Unexpected GitHub fixture request");
  });
}

const deploymentUrl = "https://candidate.example.test/?private=fixture";
const githubRateLimit = () =>
  new Response("secret-token-from-upstream", {
    status: 429,
    headers: { "Retry-After": "1" },
  });

describe("BullMQ collection with PostgreSQL and Redis", () => {
  function codeResponse() {
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                findings: [
                  { file: "f1", observation: "api_routes" },
                  { file: "f1", observation: "imports" },
                ],
              }),
            },
          ],
        },
      ],
    });
  }

  it("captures direct ownership during collection, without backfilling old scores or crediting a recycled GitHub handle", async () => {
    let providerId = 123;
    const github = githubProject({
      commitAvailable: true,
      providerId: () => providerId,
    });
    const runtime = await setup({ github });
    await runtime.start();
    const candidateProfileId = await candidate({
      platformAccounts: [githubAccount],
    });
    async function collect() {
      const run = await createRun(candidateProfileId);
      await runtime.enqueue(run.id);
      const result = await terminal(run.id);
      const score = await prisma.candidateScore.findUniqueOrThrow({
        where: { id: result.state.scoreId! },
      });
      const repo = await prisma.repositoryEvidence.findFirstOrThrow({
        where: { collectionRunId: run.id },
      });
      return { score, repo };
    }
    const original = await collect();
    expect(original.score.evidenceSummary).toMatchObject({
      ownershipAttribution: { status: "incomplete", bindings: [] },
    });
    expect(original.repo.detectedSignals).not.toHaveProperty(
      "ownershipProofId",
    );

    const proofId = randomUUID();
    const account = await prisma.platformAccount.update({
      where: {
        candidateProfileId_platform: { candidateProfileId, platform: "github" },
      },
      data: {
        isVerified: true,
        verifiedAt: new Date(),
        proofSource: "clerk",
        providerId: String(providerId),
        proofId,
      },
    });
    const verified = await collect();
    expect(verified.score.overallScore).toBe(original.score.overallScore);
    expect(verified.repo.detectedSignals).toMatchObject({
      ownershipProofId: proofId,
    });
    expect(verified.score.evidenceSummary).toMatchObject({
      ownershipAttribution: {
        status: "attributed",
        bindings: [
          { platform: "github", accountId: account.id, handle: "dev", proofId },
        ],
      },
    });
    expect(
      (
        await prisma.candidateScore.findUnique({
          where: { id: original.score.id },
        })
      )?.evidenceSummary,
    ).toEqual(original.score.evidenceSummary);

    providerId++;
    const recycled = await collect();
    expect(recycled.repo.detectedSignals).not.toHaveProperty(
      "ownershipProofId",
    );
    expect(recycled.score.evidenceSummary).toMatchObject({
      ownershipAttribution: { status: "incomplete", bindings: [] },
    });
  });

  it("stores commit-pinned advisory findings and scopes code analysis reuse to candidate and commit", async () => {
    let commit = "b".repeat(40);
    const github = githubProject({
      commitAvailable: true,
      currentCommit: () => commit,
    });
    const outbound = vi.fn<typeof fetch>(async () => codeResponse());
    const runtime = await setup({ github });
    await runtime.start(
      undefined,
      undefined,
      undefined,
      createCodeAnalysis({ OPENAI_API_KEY: "fixture-key" }, outbound),
    );
    const id = await candidate({ platformAccounts: [githubAccount] });

    async function collect(candidateId: string) {
      const run = await createRun(candidateId);
      await runtime.enqueue(run.id);
      const { run: completed, state } = await terminal(run.id);
      const records = readCollectionState(
        completed.metadata,
        completed.status,
      ).record;
      const [report] = CodeAnalysisReportSchema.array().parse(
        records.codeAnalysisReports,
      );
      const repository = await prisma.repositoryEvidence.findUniqueOrThrow({
        where: { id: report.repositoryEvidenceId },
      });
      expect(repository).toMatchObject({
        candidateProfileId: candidateId,
        collectionRunId: run.id,
      });
      return { report, scoreId: state.scoreId! };
    }

    const first = await collect(id);
    expect(first.report).toMatchObject({
      source: "openai",
      commitSha: commit,
      filesAnalyzed: 1,
      findings: [
        expect.objectContaining({
          category: "implementation",
          file: {
            path: "src/server.ts",
            blobSha: expect.stringMatching(/^[a-f0-9]{40}$/),
          },
        }),
        expect.objectContaining({ category: "architecture" }),
      ],
    });
    const second = await collect(id);
    expect(second.report.findings).toEqual(first.report.findings);
    expect(second.report.repositoryEvidenceId).not.toBe(
      first.report.repositoryEvidenceId,
    );
    expect(outbound).toHaveBeenCalledTimes(1);
    const other = await candidate({ platformAccounts: [githubAccount] });
    await collect(other);
    expect(outbound).toHaveBeenCalledTimes(2);
    commit = "c".repeat(40);
    expect((await collect(id)).report.commitSha).toBe(commit);
    expect(outbound).toHaveBeenCalledTimes(3);
  });

  it("preserves the stored numerical score and readiness through advisory fallback", async () => {
    const github = githubProject({ commitAvailable: true });
    const id = await candidate({ platformAccounts: [githubAccount] });
    const run = await createRun(id);
    const outbound = vi.fn<typeof fetch>(async () => {
      const score = await prisma.candidateScore.findFirstOrThrow({
        where: { candidateProfileId: id, collectionRunId: run.id },
      });
      before = score;
      return new Response(null, { status: 503 });
    });
    let before:
      | Awaited<ReturnType<typeof prisma.candidateScore.findFirstOrThrow>>
      | undefined;
    const runtime = await setup({ github });
    await runtime.start(
      undefined,
      undefined,
      undefined,
      createCodeAnalysis(
        { OPENAI_API_KEY: "fixture-key", OPENAI_MAX_RETRIES: "0" },
        outbound,
      ),
    );
    await runtime.enqueue(run.id);
    const { run: completed, state } = await terminal(run.id);
    expect(outbound).toHaveBeenCalledTimes(1);
    expect(before?.evidenceSummary).toHaveProperty("readiness");
    expect(
      await prisma.candidateScore.findUnique({ where: { id: state.scoreId! } }),
    ).toEqual(before);
    const { record } = readCollectionState(
      completed.metadata,
      completed.status,
    );
    expect(
      CodeAnalysisReportSchema.array().parse(record.codeAnalysisReports)[0]
        .source,
    ).toBe("deterministic");
  });

  it.each(["withdrawal", "conversion"])(
    "discards repository analysis after %s during review",
    async (reason) => {
      const github = githubProject();
      const id = await candidate({ platformAccounts: [githubAccount] });
      const outbound = vi.fn<typeof fetch>(async () => {
        if (reason === "conversion")
          await prisma.user.updateMany({
            where: { candidateProfile: { id } },
            data: { role: "recruiter" },
          });
        else
          await prisma.candidateConsent.updateMany({
            where: { candidateProfileId: id, purpose: "data_collection" },
            data: { granted: false },
          });
        return codeResponse();
      });
      const runtime = await setup({ github });
      await runtime.start(
        undefined,
        undefined,
        undefined,
        createCodeAnalysis({ OPENAI_API_KEY: "fixture-key" }, outbound),
      );
      const run = await createRun(id);
      await runtime.enqueue(run.id);
      const { run: completed, state } = await terminal(run.id, "failed");
      expect(outbound).toHaveBeenCalledTimes(1);
      expect(state.lastFailure?.code).toBe("consent_required");
      expect(
        readCollectionState(completed.metadata, completed.status).record,
      ).not.toHaveProperty("codeAnalysisReports");
    },
  );

  it("persists grounded feedback from the score checkpoint and completes the existing job", async () => {
    const runtime = await setup();
    const transport = vi.fn<typeof fetch>(async () =>
      Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  summary: "gap-projectDepth",
                  strengths: [],
                  gaps: ["gap-projectDepth"],
                  actionPlan: ["gap-projectDepth"],
                }),
              },
            ],
          },
        ],
      }),
    );
    await runtime.start(
      {},
      undefined,
      createOpenAIFeedback({ OPENAI_API_KEY: "test-key" }, transport),
    );
    const id = await candidate();
    const run = await createRun(id);
    await runtime.enqueue(run.id);
    const { state } = await terminal(run.id);
    const scores = await prisma.candidateScore.findMany({
      where: { candidateProfileId: id, collectionRunId: run.id },
      include: { feedbackReport: true },
    });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({
      id: state.scoreId,
      overallScore: 0,
      isInsufficientData: true,
      evidenceSummary: { readiness: "Insufficient Data" },
      feedbackReport: {
        candidateScoreId: state.scoreId,
        modelVersion: expect.stringMatching(/^openai:/),
        summary: expect.stringContaining(
          "Software Development Engineer assessment.",
        ),
        groundingCitations: [
          expect.objectContaining({
            label: "[gap-projectDepth] Project Depth",
          }),
        ],
      },
    });
  });

  it("recovers an unfinished scan with a completed queue job only after its lease ends", async () => {
    const runtime = await setup({}, { stalledIntervalMs: 60_000 });
    const id = await candidate();
    const run = await createRun(id);
    const job = await runtime.enqueue(run.id);
    // Simulate a queue completion without the corresponding database transition.
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const detached = new Worker(runtime.queue.name, null, {
      autorun: false,
      connection,
      prefix: runtime.queue.opts.prefix,
    });
    try {
      const token = randomUUID();
      const claimed = await detached.getNextJob(token, { block: false });
      expect(claimed.id).toBe(job.id);
      await claimed.moveToCompleted(null, token, false);
    } finally {
      await detached.close();
      connection.disconnect();
    }
    await prisma.collectionRun.update({
      where: { id: run.id },
      data: {
        status: "scanning",
        startedAt: new Date(0),
        updatedAt: new Date(0),
      },
    });
    const leaseKey = runtime.queue.toKey("candidate:" + digest(id));
    await runtime.redis.set(leaseKey, "held", "PX", 60_000);
    const worker = await runtime.start();
    await worker.reconcileInterruptedRuns();
    expect((await status(run.id)).run.status).toBe("scanning");
    expect(await runtime.redis.get(leaseKey)).toBe("held");
    await runtime.redis.del(leaseKey);
    await worker.reconcileInterruptedRuns();
    await worker.reconcileInterruptedRuns();
    const result = await status(run.id);
    expect(result.run).toMatchObject({
      status: "failed",
      errorMessage: "stalled",
      completedAt: expect.any(Date),
    });
    expect(
      result.state.logs.filter((entry) => entry.step === "failed"),
    ).toHaveLength(1);
    expect(await runtime.queue.getWaitingCount()).toBe(0);
    expect(
      await prisma.collectionRun.count({ where: { candidateProfileId: id } }),
    ).toBe(1);
  });

  it("recovers a pending PostgreSQL run whose Redis job was lost", async () => {
    const runtime = await setup();
    const id = await candidate();
    const run = await createRun(id);
    const job = await runtime.enqueue(run.id);
    expect((await status(run.id)).state).toMatchObject({
      progressPercentage: 0,
      logs: [
        {
          step: "pending",
          status: "pending",
          timestamp: run.createdAt.toISOString(),
        },
      ],
    });
    await job.remove();
    await runtime.start();
    expect(
      (await terminal(run.id)).state.logs.filter(
        ({ step }) => step === "pending",
      ),
    ).toHaveLength(1);
    expect(
      await prisma.candidateScore.count({ where: { collectionRunId: run.id } }),
    ).toBe(1);
  });

  it("runs real collectors and scanner, records progress, evidence, fallback, and one score", async () => {
    const github = githubProject();
    const codeforces = vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      return Response.json({
        status: "OK",
        result: path.endsWith("/user.info")
          ? [
              {
                handle: "dev",
                rating: 1600,
                registrationTimeSeconds: 1_700_000_000,
              },
            ]
          : [],
      });
    });
    const runtime = await setup({ github, codeforces });
    await runtime.start();
    const candidateId = await candidate({
      platformAccounts: [
        githubAccount,
        { platform: "codeforces", handle: "dev" },
        { platform: "leetcode", handle: "dev" },
        {
          platform: "atcoder",
          handle: "dev",
          collectionMethod: "manual_entry",
          manualStats: { problemsSolved: 120 },
        },
      ],
      deploymentUrls: ["http://127.0.0.1/?token=private-fixture"],
    });
    const run = await createRun(candidateId);
    const [first, duplicate] = await Promise.all([
      runtime.enqueue(run.id),
      runtime.enqueue(run.id),
    ]);
    expect(first.id).toBe(duplicate.id);
    const result = await terminal(run.id);
    expect(result.state.progressPercentage).toBe(100);
    expect(
      result.state.logs
        .filter(({ status, step }) => status === step)
        .map(({ status }) => status),
    ).toEqual([
      "pending",
      "collecting",
      "scanning",
      "scoring",
      "generating_feedback",
      "done",
    ]);
    expect(result.state.manualFallbackPlatforms).toEqual(["leetcode"]);
    expect(Object.values(result.state.checkpoints)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ issue: { reason: "blocked_address" } }),
      ]),
    );
    expect(JSON.stringify(result.state)).not.toContain("private-fixture");
    expect(result.run.startedAt).toBeInstanceOf(Date);
    expect(result.run.completedAt).toBeInstanceOf(Date);
    expect(codeforces).toHaveBeenCalledTimes(3);

    const evidence = await prisma.repositoryEvidence.findMany({
      where: { collectionRunId: run.id },
    });
    expect(evidence).toHaveLength(1);
    expect(evidence[0].detectedSignals).toMatchObject({
      signals: expect.arrayContaining(["api_routes"]),
      commitCountIsLowerBound: true,
    });
    const snapshots = await prisma.platformSnapshot.findMany({
      where: { collectionRunId: run.id },
    });
    expect(snapshots.map(({ platform }) => platform).sort()).toEqual([
      "atcoder",
      "codeforces",
      "github",
    ]);
    const scores = await prisma.candidateScore.findMany({
      where: { collectionRunId: run.id },
      include: { feedbackReport: true },
    });
    expect(scores).toHaveLength(1);
    expect(scores[0].feedbackReport?.modelVersion).toBe("deterministic-v1");
    expect(
      (
        await prisma.candidateProfile.findUniqueOrThrow({
          where: { id: candidateId },
        })
      ).collectionStatus,
    ).toBe("done");
  }, 15_000);

  it("serializes concurrent candidate runs and rejects a second run during cooldown", async () => {
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
      async () => {
        await gate;
        return { verification: null, failureReason: "blocked_address" };
      },
    );
    const runtime = await setup({ deployment }, { cooldownMs: 60_000 });
    await runtime.start();
    await runtime.start();
    const id = await candidate({ deploymentUrls: [deploymentUrl] });
    const first = await createRun(id);
    const next = await createRun(id);
    try {
      await runtime.enqueue(first.id);
      await vi.waitFor(() => expect(deployment).toHaveBeenCalledTimes(1));
      await runtime.enqueue(next.id);
      await delay(150);
      expect((await status(next.id)).run.status).toBe("pending");
      expect(deployment).toHaveBeenCalledTimes(1);
    } finally {
      unblock();
    }
    await terminal(first.id);
    const failed = await terminal(next.id, "failed");
    expect(failed.state.lastFailure).toMatchObject({
      code: "cooldown",
      retryAt: expect.any(String),
    });
    expect(deployment).toHaveBeenCalledTimes(1);
    expect(
      await prisma.candidateScore.count({ where: { candidateProfileId: id } }),
    ).toBe(1);
  });

  it("retries partial evidence only after Retry-After and preserves prior observations", async () => {
    let rateLimitedAt = 0;
    let retriedAt = 0;
    const github = vi.fn<typeof fetch>(async (url) => {
      if (new URL(String(url)).pathname === "/users/dev") {
        if (rateLimitedAt) retriedAt = Date.now();
        return Response.json(githubProfile);
      }
      if (rateLimitedAt) return Response.json([]);
      rateLimitedAt = Date.now();
      return githubRateLimit();
    });
    const runtime = await setup({ github });
    await runtime.start();
    const id = await candidate({
      platformAccounts: [githubAccount],
      notifications: true,
    });
    const run = await createRun(id);
    const job = await runtime.enqueue(run.id);
    await vi.waitFor(async () => expect(await job.getState()).toBe("delayed"), {
      timeout: 5_000,
    });
    expect(
      await prisma.notificationOutbox.count({
        where: { eventKey: { endsWith: ":" + run.id } },
      }),
    ).toBe(0);
    const partial = await status(run.id);
    expect(partial.state.lastFailure).toMatchObject({
      code: "upstream_retry",
      platform: "github",
      issue: { reason: "rate_limited", status: 429 },
    });
    expect(
      await prisma.platformSnapshot.count({
        where: { collectionRunId: run.id },
      }),
    ).toBe(1);
    const completed = await terminal(run.id);
    expect(
      await prisma.notificationOutbox.findMany({
        where: { eventKey: { endsWith: ":" + run.id } },
        select: { kind: true },
      }),
    ).toEqual([{ kind: "evaluationCompleted" }]);
    expect(retriedAt - rateLimitedAt).toBeGreaterThanOrEqual(995);
    expect(
      completed.state.logs.filter(({ step }) => step === "retry_scheduled"),
    ).toHaveLength(1);
    expect(JSON.stringify(completed.state)).not.toContain("secret-token");
    expect(
      await prisma.platformSnapshot.count({
        where: { collectionRunId: run.id },
      }),
    ).toBe(2);
  });

  it.each([
    [503, "http_error", 2],
    [200, "invalid_response", 1],
  ] as const)(
    "bounds GitHub collection after HTTP %s",
    async (status, reason, requests) => {
      const github = vi.fn<typeof fetch>(
        async () => new Response("private-payload", { status }),
      );
      const runtime = await setup({ github }, { attempts: 2 });
      await runtime.start();
      const id = await candidate({ platformAccounts: [githubAccount] });
      const run = await createRun(id);
      await runtime.enqueue(run.id);
      const { state } = await terminal(run.id);
      expect(github).toHaveBeenCalledTimes(requests);
      expect(
        state.logs.filter(({ step }) => step === "retry_scheduled"),
      ).toHaveLength(requests - 1);
      expect(state.logs).toContainEqual(
        expect.objectContaining({
          step: "evidence_partial",
          platform: "github",
          message: `Evidence incomplete (${reason}).`,
        }),
      );
      expect(JSON.stringify(state)).not.toContain("private-payload");
      expect(
        await prisma.platformSnapshot.count({
          where: { collectionRunId: run.id },
        }),
      ).toBe(0);
      const score = await prisma.candidateScore.findFirstOrThrow({
        where: { collectionRunId: run.id },
      });
      expect(score.evidenceSummary).toMatchObject({
        feedbackEvidence: {
          components: expect.arrayContaining([
            expect.objectContaining({
              key: "githubActivity",
              status: "unavailable",
            }),
            expect.objectContaining({
              key: "codingProfile",
              status: "missing",
            }),
          ]),
        },
      });
    },
  );

  it("finishes promptly under a long provider limit and uses recorded manual evidence", async () => {
    const authorizedLeetCode = vi.fn<typeof fetch>(
      async () =>
        new Response("private-payload", {
          status: 429,
          headers: { "Retry-After": "999999999" },
        }),
    );
    const runtime = await setup({ authorizedLeetCode }, { attempts: 3 });
    await runtime.start();
    const id = await candidate({
      platformAccounts: [
        {
          platform: "leetcode",
          handle: "dev",
          collectionMethod: "hybrid",
          manualStats: { problemsSolved: 0 },
        },
      ],
    });
    const run = await createRun(id);
    await runtime.enqueue(run.id);
    const { state } = await terminal(run.id);
    expect(authorizedLeetCode).toHaveBeenCalledTimes(1);
    expect(state.logs.some(({ step }) => step === "retry_scheduled")).toBe(
      false,
    );
    expect(state.manualFallbackPlatforms).toEqual(["leetcode"]);
    expect(Object.values(state.checkpoints)).toContainEqual({
      retry: false,
      issue: {
        reason: "rate_limited",
        status: 429,
        retryAt: expect.any(String),
      },
    });
    const ttl = await runtime.redis.pttl(runtime.rateKey("leetcode"));
    expect(ttl).toBeGreaterThan(86_390_000);
    expect(ttl).toBeLessThanOrEqual(86_400_000);
    const snapshots = await prisma.platformSnapshot.findMany({
      where: { collectionRunId: run.id },
    });
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      collectionMethod: "manual_entry",
      trustWeight: 0,
      rawPayload: {},
      normalizedMetrics: { problemsSolved: 0 },
    });
    const score = await prisma.candidateScore.findFirstOrThrow({
      where: { collectionRunId: run.id },
    });
    expect(score.evidenceSummary).toMatchObject({
      provenance: {
        coding: [
          {
            platform: "leetcode",
            source: "self_reported",
            snapshotId: snapshots[0].id,
          },
        ],
      },
      feedbackEvidence: {
        components: expect.arrayContaining([
          expect.objectContaining({ key: "codingProfile", status: "observed" }),
        ]),
      },
    });
    expect(score.componentBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "codingProfile",
          rawScore: 0,
          isAvailable: true,
        }),
      ]),
    );
  });

  it("cancels a timed-out request while waiting for the shared Codeforces pace limit", async () => {
    const runtime = await setup();
    const prefix = runtime
      .rateKey("codeforces")
      .replace(/:rate:codeforces$/, "");
    const transport = createCollectionTransport(
      runtime.redis,
      prefix,
      async () => {},
      new AbortController().signal,
    );
    const outbound = vi.fn<typeof fetch>(async () => new Response(null));
    const request = transport.wrap("codeforces", outbound);
    const url = "https://codeforces.com/api/user.info?handles=dev";
    await request(url);
    await expect(
      request(url, { signal: AbortSignal.timeout(25) }),
    ).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(outbound).toHaveBeenCalledTimes(1);
  }, 1_000);

  it("blocks another candidate from requesting the same rate-limited upstream", async () => {
    const github = vi.fn<typeof fetch>(async () => githubRateLimit());
    const runtime = await setup({ github }, { attempts: 1 });
    await runtime.start();
    const left = await candidate({ platformAccounts: [githubAccount] });
    const right = await candidate({ platformAccounts: [githubAccount] });
    const first = await createRun(left);
    await runtime.enqueue(first.id);
    await terminal(first.id);
    const second = await createRun(right);
    await runtime.enqueue(second.id);
    await terminal(second.id);
    expect(github).toHaveBeenCalledTimes(1);
  });

  it("blocks collection without consent and rechecks a withdrawal before retry", async () => {
    const github = vi.fn<typeof fetch>(async () => githubRateLimit());
    const runtime = await setup({ github });
    await runtime.start();
    const denied = await candidate({
      platformAccounts: [githubAccount],
      granted: false,
    });
    const deniedRun = await createRun(denied);
    await runtime.enqueue(deniedRun.id);
    expect(
      (await terminal(deniedRun.id, "failed")).state.lastFailure?.code,
    ).toBe("consent_required");
    expect(github).not.toHaveBeenCalled();

    const id = await candidate({ platformAccounts: [githubAccount] });
    const run = await createRun(id);
    const job = await runtime.enqueue(run.id);
    await vi.waitFor(async () => expect(await job.getState()).toBe("delayed"), {
      timeout: 5_000,
    });
    await prisma.candidateConsent.updateMany({
      where: { candidateProfileId: id },
      data: { granted: false },
    });
    const failed = await terminal(run.id, "failed");
    expect(failed.state.lastFailure).toMatchObject({
      code: "consent_required",
      attempt: 2,
    });
    expect(github).toHaveBeenCalledTimes(1);
    expect(
      await prisma.candidateScore.count({ where: { collectionRunId: run.id } }),
    ).toBe(0);
  });

  it("rechecks withdrawal between external requests in the same attempt", async () => {
    const id = await candidate({ platformAccounts: [githubAccount] });
    const github = vi.fn<typeof fetch>(async () => {
      await prisma.candidateConsent.updateMany({
        where: { candidateProfileId: id },
        data: { granted: false },
      });
      return Response.json(githubProfile);
    });
    const runtime = await setup({ github }, { attempts: 1 });
    await runtime.start();
    const run = await createRun(id);
    await runtime.enqueue(run.id);
    expect((await terminal(run.id, "failed")).state.lastFailure?.code).toBe(
      "consent_required",
    );
    expect(github).toHaveBeenCalledTimes(1);
  });

  it("retries worker exceptions with capped backoff and persists sanitized terminal failures", async () => {
    const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
      async () => {
        throw new Error("postgresql://private:secret@internal-host/private");
      },
    );
    const runtime = await setup(
      { deployment },
      { backoffMs: 40, maxBackoffMs: 65, attempts: 3 },
    );
    const operator = await prisma.user.create({
      data: { clerkUserId: "day5-worker-admin-" + randomUUID(), role: "admin" },
    });
    createdUsers.push(operator.id);
    const worker = await runtime.start();
    const id = await candidate({
      deploymentUrls: [deploymentUrl],
      notifications: true,
    });
    const run = await createRun(id);
    const job = await runtime.enqueue(run.id);
    const failed = await terminal(run.id, "failed");
    expect(failed.state.lastFailure).toEqual({
      code: "worker_error",
      attempt: 3,
    });
    expect(
      failed.state.logs.filter(({ step }) => step === "retry_scheduled"),
    ).toHaveLength(2);
    expect(deployment).toHaveBeenCalledTimes(3);
    await vi.waitFor(async () => expect(await job.getState()).toBe("failed"));
    expect(JSON.stringify(await runtime.queue.getJob(job.id!))).not.toContain(
      "internal-host",
    );
    expect(JSON.stringify(failed)).not.toContain("private:secret");
    expect(worker.onError).not.toHaveBeenCalled();
    const events = await prisma.notificationOutbox.findMany({
      where: { eventKey: { endsWith: ":" + run.id } },
      select: {
        kind: true,
        reference: true,
        userId: true,
        user: { select: { role: true } },
      },
    });
    expect(events.filter(({ user }) => user.role === "candidate")).toEqual([
      {
        kind: "evaluationFailed",
        reference: null,
        user: { role: "candidate" },
        userId: expect.any(String),
      },
    ]);
    expect(events.find(({ userId }) => userId === operator.id)).toMatchObject({
      kind: "evaluationNeedsReview",
      reference: null,
    });
    expect(
      events
        .filter(({ user }) => user.role === "admin")
        .every(
          ({ kind, reference }) =>
            kind === "evaluationNeedsReview" && reference === null,
        ),
    ).toBe(true);
  });

  it(
    "recovers a stalled run after worker loss and lease expiry without repeating saved evidence",
    { timeout: 15_000 },
    async () => {
      const github = githubProject();
      const deploymentEntered = new EventEmitter();
      const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
        async ({ signal }) => {
          deploymentEntered.emit("entered");
          await delay(60_000, undefined, { signal });
          return { verification: null, failureReason: "timeout" };
        },
      );
      const runtime = await setup({ github, deployment }, { lockMs: 30_000 });
      const abandoned = await runtime.start();
      const id = await candidate({
        platformAccounts: [githubAccount],
        deploymentUrls: [deploymentUrl],
      });
      const run = await createRun(id);
      const scanning = once(deploymentEntered, "entered", {
        signal: AbortSignal.timeout(5_000),
      });
      const job = await runtime.enqueue(run.id);
      await scanning;
      expect(deployment).toHaveBeenCalledTimes(1);
      expect((await status(run.id)).run.status).toBe("scanning");
      const githubCalls = github.mock.calls.length;
      await abandoned.crash();
      await runtime.expireAbandonedLocks(job.id!, id);

      const recoveredProbe = vi.fn<
        NonNullable<CollectionTransports["deployment"]>
      >(async () => ({ verification: null, failureReason: "blocked_address" }));
      await runtime.start({ github, deployment: recoveredProbe });
      const completed = await terminal(run.id);
      expect(
        completed.state.logs.filter(({ step }) => step === "scanning"),
      ).toHaveLength(1);
      expect(github).toHaveBeenCalledTimes(githubCalls);
      expect(recoveredProbe).toHaveBeenCalledTimes(1);
      expect(
        await prisma.candidateScore.count({
          where: { collectionRunId: run.id },
        }),
      ).toBe(1);
      expect(
        await prisma.repositoryEvidence.count({
          where: { collectionRunId: run.id },
        }),
      ).toBe(1);
    },
  );

  it(
    "persists a terminal failure after BullMQ exhausts stalled-job recovery",
    { timeout: 15_000 },
    async () => {
      const deploymentEntered = new EventEmitter();
      const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
        async ({ signal }) => {
          deploymentEntered.emit("entered");
          await delay(60_000, undefined, { signal });
          return { verification: null, failureReason: "timeout" };
        },
      );
      const runtime = await setup({ deployment }, { lockMs: 30_000 });
      const id = await candidate({ deploymentUrls: [deploymentUrl] });
      const run = await createRun(id);
      const first = await runtime.start();
      const firstScan = once(deploymentEntered, "entered", {
        signal: AbortSignal.timeout(5_000),
      });
      const job = await runtime.enqueue(run.id);
      await firstScan;
      await first.crash();
      await runtime.expireAbandonedLocks(job.id!, id);
      const secondScan = once(deploymentEntered, "entered", {
        signal: AbortSignal.timeout(5_000),
      });
      const second = await runtime.start();
      await secondScan;
      expect((await runtime.queue.getJob(job.id!))?.stalledCounter).toBe(1);
      await second.crash();
      await runtime.expireAbandonedLocks(job.id!, id);

      const events = new QueueEvents(runtime.queue.name, {
        connection: { ...runtime.redis.options, maxRetriesPerRequest: null },
        prefix: runtime.queue.opts.prefix,
      });
      cleanups.push(() => events.close());
      await events.waitUntilReady();
      await runtime.start();
      await expect(job.waitUntilFinished(events, 5_000)).rejects.toThrow(
        "job stalled more than allowable limit",
      );
      expect(deployment).toHaveBeenCalledTimes(2);
      expect((await terminal(run.id, "failed")).state.lastFailure).toEqual({
        code: "stalled",
      });
    },
  );

  it("drains an active run on graceful shutdown", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
      async () => {
        await gate;
        return { verification: null, failureReason: "blocked_address" };
      },
    );
    const runtime = await setup({ deployment });
    const worker = await runtime.start();
    const id = await candidate({ deploymentUrls: [deploymentUrl] });
    const run = await createRun(id);
    await runtime.enqueue(run.id);
    await vi.waitFor(() => expect(deployment).toHaveBeenCalledTimes(1));
    const closed = vi.fn();
    const closing = worker.close().then(closed);
    try {
      await delay(100);
      expect(closed).not.toHaveBeenCalled();
    } finally {
      finish();
    }
    await closing;
    expect((await status(run.id)).run.status).toBe("done");
  });
});

const cacheTtls = {
  github: 30_000,
  codeforces: 35_000,
  leetcode: 40_000,
  repository: 45_000,
};
const cacheUnavailable = "redis://127.0.0.1:1";

function callsAt(github: ReturnType<typeof githubProject>, pattern: RegExp) {
  return github.mock.calls.filter(([url]) =>
    pattern.test(new URL(String(url)).pathname),
  ).length;
}

async function evaluateRun(
  runtime: Awaited<ReturnType<typeof setup>>,
  id: string,
  forceRefresh = false,
) {
  const run = await createRun(id, forceRefresh);
  await runtime.enqueue(run.id);
  await terminal(run.id);
  return run;
}

function platformEvidence(
  collectionRunId: string,
  platform: "github" | "leetcode" | "codeforces" = "github",
) {
  return prisma.platformSnapshot.findFirstOrThrow({
    where: { collectionRunId, platform },
  });
}

describe("Redis evidence cache", () => {
  it("reuses GitHub and repository observations across jobs without changing time, provenance or scoring", async () => {
    const secret = "private-auth-token-in-untrusted-payload";
    const github = githubProject({ commitAvailable: true, secret });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    const candidateId = await candidate({ platformAccounts: [githubAccount] });
    const first = await evaluateRun(runtime, candidateId);
    const second = await evaluateRun(runtime, candidateId);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(callsAt(github, /\/repos$/)).toBe(2);
    expect(callsAt(github, /\/commits\/heads/)).toBe(2);
    expect(callsAt(github, /\/git\/trees\//)).toBe(1);
    expect(callsAt(github, /\/git\/blobs\//)).toBe(1);

    const original = await platformEvidence(first.id);
    const cached = await platformEvidence(second.id);
    expect(cached.id).not.toBe(original.id);
    expect(cached.candidateProfileId).toBe(candidateId);
    expect(cached.fetchedAt).toEqual(original.fetchedAt);
    expect(cached.createdAt).toEqual(original.createdAt);
    expect(cached.normalizedMetrics).toMatchObject({
      provenance: (original.normalizedMetrics as Record<string, unknown>)
        .provenance,
    });
    const repo = (collectionRunId: string) =>
      prisma.repositoryEvidence.findFirstOrThrow({
        where: { collectionRunId },
      });
    const oldRepo = await repo(first.id);
    const replayedRepo = await repo(second.id);
    expect(replayedRepo.id).not.toBe(oldRepo.id);
    expect(replayedRepo.createdAt).toEqual(oldRepo.createdAt);
    expect(replayedRepo.detectedSignals).toEqual(oldRepo.detectedSignals);

    const scores = await prisma.candidateScore.findMany({
      where: { collectionRunId: { in: [first.id, second.id] } },
    });
    expect(scores).toHaveLength(2);
    expect(scores[1].overallScore).toBe(scores[0].overallScore);
    expect(scores[1].componentBreakdown).toEqual(scores[0].componentBreakdown);

    for (const kind of ["github", "repository"] as const) {
      const keys = await runtime.cacheKeys(kind);
      expect(keys).toHaveLength(1);
      const ttl = await runtime.redis.pttl(keys[0]);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(cacheTtls[kind]);
      expect(await runtime.redis.get(keys[0])).not.toContain(secret);
    }
  });

  it("refreshes expired platform and repository entries independently", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, id);
    const [repo] = await runtime.cacheKeys("repository");
    await runtime.redis.pexpire(repo, 25);
    await vi.waitFor(async () =>
      expect(await runtime.redis.exists(repo)).toBe(0),
    );
    await evaluateRun(runtime, id);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);

    const [platform] = await runtime.cacheKeys("github");
    await runtime.redis.pexpire(platform, 25);
    await vi.waitFor(async () =>
      expect(await runtime.redis.exists(platform)).toBe(0),
    );
    await evaluateRun(runtime, id);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(2);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);
  });

  it("keys analysis by current commit and excludes repositories that become private", async () => {
    let commit = "b".repeat(40);
    let privateRepo = false;
    const github = githubProject({
      commitAvailable: true,
      currentCommit: () => commit,
      isPrivate: () => privateRepo,
    });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, id);
    commit = "c".repeat(40);
    const second = await evaluateRun(runtime, id);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);
    const observed = await prisma.repositoryEvidence.findFirstOrThrow({
      where: { collectionRunId: second.id },
    });
    expect(observed.detectedSignals).toMatchObject({
      provenance: { commitSha: commit },
    });

    privateRepo = true;
    const third = await evaluateRun(runtime, id);
    expect(callsAt(github, /\/repos$/)).toBe(3);
    expect(
      await prisma.repositoryEvidence.count({
        where: { collectionRunId: third.id },
      }),
    ).toBe(0);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);
  });

  it("does not reuse a GitHub cache hit or repeat revalidation during an outage", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, { attempts: 1 }, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, id);
    const previousCalls = github.mock.calls.length;
    github.mockImplementation(async () => new Response(null, { status: 503 }));
    const run = await evaluateRun(runtime, id);
    expect(
      github.mock.calls
        .slice(previousCalls)
        .map(([url]) => new URL(String(url)).pathname),
    ).toEqual(["/users/dev/repos"]);
    expect(
      await prisma.platformSnapshot.count({
        where: { collectionRunId: run.id },
      }),
    ).toBe(0);
    expect((await status(run.id)).state.logs).toContainEqual(
      expect.objectContaining({
        step: "evidence_partial",
        platform: "github",
        message: "Evidence incomplete (http_error).",
      }),
    );
  });

  it("treats malformed entries and a copied foreign candidate value as misses", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    const a = await candidate({ platformAccounts: [githubAccount] });
    const b = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, a);
    const [aKey] = await runtime.cacheKeys("github");
    const aPayload = (await runtime.redis.get(aKey))!;
    await evaluateRun(runtime, b);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(2);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);
    const bKey = (await runtime.cacheKeys("github")).find(
      (key) => key !== aKey,
    )!;
    await runtime.redis.set(bKey, aPayload, "PX", cacheTtls.github);
    const [repo] = await runtime.cacheKeys("repository");
    await runtime.redis.set(repo, "{broken", "PX", cacheTtls.repository);
    const third = await evaluateRun(runtime, b);
    expect((await platformEvidence(third.id)).candidateProfileId).toBe(b);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(3);

    await Promise.all(
      (await runtime.cacheKeys("repository")).map((key) =>
        runtime.redis.set(
          key,
          JSON.stringify({
            key,
            storedAt: Date.now(),
            value: { qualityScore: 100 },
          }),
          "PX",
          cacheTtls.repository,
        ),
      ),
    );
    const previousTreeCalls = callsAt(github, /\/git\/trees\//);
    await evaluateRun(runtime, b);
    expect(callsAt(github, /\/git\/trees\//)).toBe(previousTreeCalls + 1);
  });

  it("invalidates cache entries on relink and does not reuse observations after consent withdrawal", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    const first = await evaluateRun(runtime, id);
    const distinctAccount = () =>
      prisma.platformAccount.findFirstOrThrow({
        where: { candidateProfileId: id },
      });
    const original = await distinctAccount();
    await prisma.platformAccount.delete({ where: { id: original.id } });
    await prisma.platformAccount.create({
      data: { candidateProfileId: id, ...githubAccount },
    });
    const next = await evaluateRun(runtime, id);
    const before = await platformEvidence(first.id);
    const after = await platformEvidence(next.id);
    expect(after.fetchedAt.getTime()).toBeGreaterThan(
      before.fetchedAt.getTime(),
    );
    expect(callsAt(github, /^\/users\/dev$/)).toBe(2);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);

    await prisma.candidateConsent.updateMany({
      where: { candidateProfileId: id },
      data: { granted: false },
    });
    const denied = await createRun(id);
    await runtime.enqueue(denied.id);
    await terminal(denied.id, "failed");
    expect(
      await prisma.platformSnapshot.count({
        where: { collectionRunId: denied.id },
      }),
    ).toBe(0);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(2);
    await prisma.candidateConsent.updateMany({
      where: { candidateProfileId: id },
      data: { granted: true },
    });
    await evaluateRun(runtime, id);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(3);
    expect(callsAt(github, /\/git\/trees\//)).toBe(3);
  });

  it("discards materialized cache hits from an account relinked before scoring", async () => {
    const github = githubProject({ commitAvailable: true });
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const deployment = vi.fn<NonNullable<CollectionTransports["deployment"]>>(
      async () => {
        await gate;
        return { verification: null, failureReason: "blocked_address" };
      },
    );
    const runtime = await setup({ github, deployment }, {}, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, id);
    await prisma.candidateProfile.update({
      where: { id },
      data: { deploymentUrls: [deploymentUrl] },
    });
    const run = await createRun(id);
    try {
      await runtime.enqueue(run.id);
      await vi.waitFor(() => expect(deployment).toHaveBeenCalledTimes(1));
      expect(
        await prisma.repositoryEvidence.count({
          where: { collectionRunId: run.id },
        }),
      ).toBe(1);
      await prisma.platformAccount.deleteMany({
        where: { candidateProfileId: id },
      });
      await prisma.platformAccount.create({
        data: { candidateProfileId: id, ...githubAccount },
      });
    } finally {
      finish();
    }
    await terminal(run.id);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    const score = await prisma.candidateScore.findFirstOrThrow({
      where: { collectionRunId: run.id },
    });
    expect(score.evidenceSummary).toMatchObject({
      repositoriesAnalyzed: 0,
      provenance: { githubSnapshotId: null, repositoryEvidenceIds: [] },
    });
  });

  it("force-refreshes every evidence kind and persists the new generation across cache outages", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, {}, cacheTtls);
    const normal = await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    const original = await evaluateRun(runtime, id);
    const refreshed = await evaluateRun(runtime, id, true);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(2);
    expect(callsAt(github, /\/git\/trees\//)).toBe(2);
    const afterRefresh = await evaluateRun(runtime, id);
    expect((await platformEvidence(afterRefresh.id)).fetchedAt).toEqual(
      (await platformEvidence(refreshed.id)).fetchedAt,
    );
    expect(
      (await platformEvidence(afterRefresh.id)).fetchedAt.getTime(),
    ).toBeGreaterThan(
      (await platformEvidence(original.id)).fetchedAt.getTime(),
    );
    await normal.close();

    const disconnected = await runtime.start({ github }, cacheUnavailable);
    const outageRefresh = await evaluateRun(runtime, id, true);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(3);
    await disconnected.close();
    await runtime.start();
    const recovered = await evaluateRun(runtime, id);
    expect(
      (await platformEvidence(recovered.id)).fetchedAt.getTime(),
    ).toBeGreaterThan(
      (await platformEvidence(outageRefresh.id)).fetchedAt.getTime(),
    );
    expect(callsAt(github, /^\/users\/dev$/)).toBe(4);
  });

  it("uses the guarded upstream path during a cache outage and respects shared rate limits", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, { attempts: 1 }, cacheTtls);
    await runtime.start({ github }, cacheUnavailable);
    const first = await candidate({ platformAccounts: [githubAccount] });
    await evaluateRun(runtime, first);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(await runtime.cacheKeys("github")).toHaveLength(0);

    await runtime.redis.set(runtime.rateKey("github"), "limited", "PX", 5_000);
    const second = await candidate({ platformAccounts: [githubAccount] });
    const limited = await evaluateRun(runtime, second);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(
      await prisma.platformSnapshot.count({
        where: { collectionRunId: limited.id },
      }),
    ).toBe(0);
  });

  it("uses the candidate lease to coalesce parallel cache fills across workers", async () => {
    const github = githubProject({ commitAvailable: true });
    const runtime = await setup({ github }, {}, cacheTtls);
    await runtime.start();
    await runtime.start();
    const id = await candidate({ platformAccounts: [githubAccount] });
    const [a, b] = await Promise.all([createRun(id), createRun(id)]);
    await Promise.all([runtime.enqueue(a.id), runtime.enqueue(b.id)]);
    await Promise.all([terminal(a.id), terminal(b.id)]);
    expect(callsAt(github, /^\/users\/dev$/)).toBe(1);
    expect(callsAt(github, /\/git\/trees\//)).toBe(1);
  });

  it("caches normalized Codeforces and authorized LeetCode evidence with platform-specific TTLs", async () => {
    const codeforces = vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      return Response.json({
        status: "OK",
        result: path.endsWith("/user.info")
          ? [
              {
                handle: "dev",
                rating: 1600,
                registrationTimeSeconds: 1_700_000_000,
              },
            ]
          : [],
      });
    });
    const authorizedLeetCode = vi.fn<typeof fetch>(async () =>
      Response.json({
        data: {
          matchedUser: {
            username: "dev",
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
      }),
    );
    const runtime = await setup(
      { codeforces, authorizedLeetCode },
      {},
      cacheTtls,
    );
    const authorizedWorker = await runtime.start();
    const id = await candidate({
      platformAccounts: [
        { platform: "codeforces", handle: "dev" },
        { platform: "leetcode", handle: "dev" },
      ],
    });
    const first = await evaluateRun(runtime, id);
    const second = await evaluateRun(runtime, id);
    expect(codeforces).toHaveBeenCalledTimes(3);
    expect(authorizedLeetCode).toHaveBeenCalledTimes(1);
    for (const platform of ["codeforces", "leetcode"] as const) {
      const a = await platformEvidence(first.id, platform);
      const b = await platformEvidence(second.id, platform);
      expect(a.fetchedAt).toEqual(b.fetchedAt);
      expect(b.rawPayload).toEqual({});
      const [key] = await runtime.cacheKeys(platform);
      expect(await runtime.redis.pttl(key)).toBeGreaterThan(0);
      expect(await runtime.redis.pttl(key)).toBeLessThanOrEqual(
        cacheTtls[platform],
      );
    }
    await authorizedWorker.close();
    await runtime.start({ codeforces });
    const withoutAuthorization = await evaluateRun(runtime, id);
    expect(
      await prisma.platformSnapshot.count({
        where: {
          collectionRunId: withoutAuthorization.id,
          platform: "leetcode",
        },
      }),
    ).toBe(0);
    expect(
      (await status(withoutAuthorization.id)).state.manualFallbackPlatforms,
    ).toContain("leetcode");
  }, 15_000);
});

it("finalizes the same deterministic checkpoint after exhausted advisory retries", async () => {
  const runtime = await setup({}, { attempts: 2 });
  const generate = vi.fn(async () => {
    throw new Error("advisory unavailable");
  });
  await runtime.start({}, undefined, {
    modelVersion: "test-advisory",
    generate,
  });
  const profile = await candidate();
  const run = await createRun(profile);
  await runtime.enqueue(run.id);
  const result = await terminal(run.id);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(result.run.metadata).toMatchObject({ advisoryUnavailable: true });
  const scores = await prisma.candidateScore.findMany({
    where: { collectionRunId: run.id },
    include: { feedbackReport: true },
  });
  expect(scores).toHaveLength(1);
  expect(scores[0]).toMatchObject({
    id: result.state.scoreId,
    feedbackReport: null,
  });
});

it("advances reconciliation past persistent earlier rows and wraps", async () => {
  const runtime = await setup({}, { stalledIntervalMs: 60000 });
  await runtime.queue.pause();
  const candidateProfileId = await candidate();
  const ids = Array.from(
    { length: 51 },
    (_, i) => candidateProfileId + "-" + String(i).padStart(2, "0"),
  );
  await prisma.collectionRun.createMany({
    data: ids.map((id) => ({
      id,
      candidateProfileId,
      updatedAt: new Date(0),
      metadata: {
        pipeline: pendingCollectionPipeline(
          runtime.queue.opts.prefix!,
          new Date(0),
        ),
      },
    })),
  });
  const worker = await runtime.start();
  await worker.reconcileInterruptedRuns();
  expect(await runtime.queue.getWaitingCount()).toBe(50);
  await worker.reconcileInterruptedRuns();
  expect(await runtime.queue.getWaitingCount()).toBe(51);
  const [job] = await runtime.queue.getJobs(["waiting"], 0, 0, true);
  await job.remove();
  await worker.reconcileInterruptedRuns();
  expect(await runtime.queue.getWaitingCount()).toBe(51);
});

describe("GitLab public repository collection", () => {
  const account = {
    platform: "gitlab",
    handle: "dev_lab",
    providerId: "42",
    isVerified: true,
    verifiedAt: new Date(date),
    proofSource: "clerk",
    proofId: "lab-proof",
  } as const;
  const source = Buffer.from(
    'import express from "express"; const app = express(); app.get("/api/tasks", (req, res) => res.json([{id: 1}]));',
  );
  const sha = createHash("sha1")
    .update(`blob ${source.length}\0`)
    .update(source)
    .digest("hex");
  function fixture(isForked = false, namespaceId = 37) {
    const namespace = { id: 37, kind: "user", full_path: "dev_lab" };
    return vi.fn<typeof fetch>(async (url, options) => {
      expect(options?.redirect).toBe("error");
      expect(new Headers(options?.headers).has("authorization")).toBe(false);
      const { pathname, origin } = new URL(String(url));
      expect(origin).toBe("https://gitlab.com");
      const head = { id: "c".repeat(40), committed_date: date };
      if (pathname.endsWith("/users"))
        return Response.json([{ id: 42, username: "dev_lab" }]);
      if (pathname.endsWith("/projects"))
        return Response.json([
          { id: 13, path_with_namespace: "dev_lab/project", namespace },
        ]);
      if (pathname === "/api/graphql")
        return Response.json({
          data: {
            project: {
              id: "gid://gitlab/Project/13",
              fullPath: "dev_lab/project",
              isForked,
            },
          },
        });
      if (pathname.endsWith("/projects/13"))
        return Response.json({
          id: 13,
          namespace: { ...namespace, id: namespaceId },
          path: "project",
          path_with_namespace: "dev_lab/project",
          visibility: "public",
          default_branch: "main",
          star_count: 4,
          forks_count: 0,
          description: null,
          last_activity_at: date,
        });
      if (pathname.endsWith("/commits/main")) return Response.json(head);
      if (pathname.endsWith("/commits")) return Response.json([head]);
      if (pathname.endsWith("/languages"))
        return Response.json({ TypeScript: 99.5 });
      if (pathname.endsWith("/tree"))
        return Response.json([
          { path: "server.ts", type: "blob", mode: "100644", id: sha },
        ]);
      if (pathname.endsWith("/blobs/" + sha))
        return Response.json({
          sha,
          size: source.length,
          content: source.toString("base64"),
          encoding: "base64",
        });
      throw Error("unexpected GitLab route");
    });
  }
  it.each([
    [true, 37],
    [false, 38],
  ] as const)(
    "rejects forks and changed namespaces (%s, %i)",
    async (forked, namespaceId) => {
      const gitlab = fixture(forked, namespaceId);
      const runtime = await setup({ gitlab }, { attempts: 1 });
      await runtime.start();
      const id = await candidate({
        platformAccounts: [{ platform: "gitlab", handle: account.handle }],
      });
      const run = await evaluateRun(runtime, id);
      expect(callsAt(gitlab, /projects\/13/)).toBe(1);
      expect(callsAt(gitlab, /commits/)).toBe(0);
      expect(
        await prisma.repositoryEvidence.count({
          where: { collectionRunId: run.id },
        }),
      ).toBe(0);
    },
  );
  it("pins GitLab scans, reuses immutable analysis, excludes private claims and invalidates on relink", async () => {
    const gitlab = fixture();
    const runtime = await setup({ gitlab }, { attempts: 1 }, cacheTtls);
    await runtime.start();
    const id = await candidate({
      platformAccounts: [
        account,
        {
          platform: "hackerrank",
          handle: "rank",
          collectionMethod: "manual_entry",
          manualStats: { problemsSolved: 300, certifications: "SQL" },
        },
      ],
    });
    const first = await evaluateRun(runtime, id);
    const where = { collectionRunId: first.id };
    const lab = await prisma.platformSnapshot.findFirstOrThrow({
      where: { ...where, platform: "gitlab" },
    });
    expect(
      (
        await prisma.platformAccount.findFirstOrThrow({
          where: { candidateProfileId: id, platform: "gitlab" },
        })
      ).lastSyncedAt,
    ).toEqual(lab.fetchedAt);
    expect(lab.normalizedMetrics).toMatchObject({
      ownershipProofId: "lab-proof",
      repositories: [
        {
          projectCommitCount: 1,
          commitCount: null,
          languagePercentages: { TypeScript: 99.5 },
        },
      ],
    });
    const repo = await prisma.repositoryEvidence.findFirstOrThrow({ where });
    expect(repo.detectedSignals).toMatchObject({
      ownershipProofId: "lab-proof",
      provenance: { source: "gitlab_rest", commitSha: "c".repeat(40) },
    });
    const score = await prisma.candidateScore.findFirstOrThrow({ where });
    expect(score.evidenceSummary).toMatchObject({
      provenance: {
        gitlabSnapshotId: lab.id,
        coding: [{ platform: "hackerrank", source: "self_reported" }],
      },
      supportedAssessment: {
        isInsufficientData: true,
        evidenceSummary: {
          ownershipAttribution: { bindings: [{ platform: "gitlab" }] },
          provenance: { coding: [] },
        },
      },
    });
    await evaluateRun(runtime, id);
    expect(callsAt(gitlab, /blobs/)).toBe(1);
    await prisma.platformAccount.deleteMany({
      where: { candidateProfileId: id, platform: "gitlab" },
    });
    await prisma.platformAccount.create({
      data: {
        candidateProfileId: id,
        platform: "gitlab",
        handle: account.handle,
      },
    });
    const next = await evaluateRun(runtime, id);
    expect(callsAt(gitlab, /blobs/)).toBe(2);
    expect(
      (
        await prisma.repositoryEvidence.findFirstOrThrow({
          where: { collectionRunId: next.id },
        })
      ).detectedSignals,
    ).not.toHaveProperty("ownershipProofId");
  });
  it("stops before listing a reassigned GitLab username with a different numeric ID", async () => {
    const gitlab = fixture();
    const runtime = await setup({ gitlab }, { attempts: 1 }, cacheTtls);
    await runtime.start();
    const id = await candidate({
      platformAccounts: [{ ...account, providerId: "43" }],
    });
    cleanups.push(async () => {
      await prisma.platformAccount.deleteMany({
        where: { candidateProfileId: id },
      });
    });
    const run = await evaluateRun(runtime, id);
    const where = { collectionRunId: run.id };
    expect(gitlab).toHaveBeenCalledTimes(1);
    expect(await prisma.platformSnapshot.count({ where })).toBe(0);
    expect(await prisma.repositoryEvidence.count({ where })).toBe(0);
    expect(await runtime.cacheKeys("repository")).toHaveLength(0);
  });
  it("isolates GitLab analysis on same-row proof renewal and consent regrant", async () => {
    const gitlab = fixture();
    const runtime = await setup({ gitlab }, { attempts: 1 }, cacheTtls);
    await runtime.start();
    const id = await candidate({ platformAccounts: [account] });
    const where = { candidateProfileId: id };
    cleanups.push(async () => {
      await prisma.platformAccount.deleteMany({ where });
    });
    await evaluateRun(runtime, id);
    await prisma.platformAccount.updateMany({
      where,
      data: {
        isVerified: false,
        lastSyncedAt: null,
        ownershipEndedAt: new Date(),
      },
    });
    await prisma.platformAccount.updateMany({
      where,
      data: {
        isVerified: true,
        verifiedAt: new Date(),
        ownershipEndedAt: null,
        proofId: "new-proof",
      },
    });
    const fresh = await evaluateRun(runtime, id);
    expect(callsAt(gitlab, /blobs/)).toBe(2);
    expect(
      (
        await prisma.repositoryEvidence.findFirstOrThrow({
          where: { collectionRunId: fresh.id },
        })
      ).detectedSignals,
    ).toMatchObject({ ownershipProofId: "new-proof" });
    await prisma.candidateConsent.updateMany({
      where,
      data: { granted: false },
    });
    const requests = gitlab.mock.calls.length;
    const denied = await createRun(id);
    await runtime.enqueue(denied.id);
    expect((await terminal(denied.id, "failed")).state.lastFailure?.code).toBe(
      "consent_required",
    );
    expect(gitlab).toHaveBeenCalledTimes(requests);
    await prisma.candidateConsent.updateMany({
      where,
      data: { granted: true },
    });
    await evaluateRun(runtime, id);
    expect(callsAt(gitlab, /blobs/)).toBe(3);
  });
  it("stops before listing GitLab projects if consent is withdrawn", async () => {
    const id = await candidate({ platformAccounts: [account] });
    const gitlab = vi.fn<typeof fetch>(async () => {
      await prisma.candidateConsent.updateMany({
        where: { candidateProfileId: id },
        data: { granted: false },
      });
      return Response.json([{ id: 42, username: account.handle }]);
    });
    const runtime = await setup({ gitlab }, { attempts: 1 });
    await runtime.start();
    const run = await createRun(id);
    await runtime.enqueue(run.id);
    expect((await terminal(run.id, "failed")).state.lastFailure?.code).toBe(
      "consent_required",
    );
    expect(gitlab).toHaveBeenCalledTimes(1);
  });
});
