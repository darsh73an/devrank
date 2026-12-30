import { randomUUID } from "node:crypto";
import express from "express";
import Redis from "ioredis";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  CollectionDeadLetterSchema,
  CollectionRunSchema,
  CollectionStatusResponseSchema,
  type CollectionStatus,
} from "@devrank/contracts";
import { startCollectionWorker } from "../../worker/src/collection/queue";
import { seedDatabase } from "../prisma/seed";
import {
  collectionConfig,
  collectionJobId,
  createCollectionQueue,
  pendingCollectionPipeline,
} from "../src/collection";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createAdminRouter } from "../src/routes/admin";
import { createCandidateRouter } from "../src/routes/candidate";
import { createCollectionService } from "../src/services/collection";
import { collectionPenaltyAction } from "../src/services/collectionTriggerAbuse";

const prefix = `day19-${randomUUID()}`;
const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:56379";
const unavailableUrl = "redis://127.0.0.1:1";
const config = collectionConfig.parse({
  cooldownMs: 60_000,
  lockMs: 600,
  stalledIntervalMs: 150,
  backoffMs: 50,
  maxBackoffMs: 100,
});
const collectPath = "/api/v1/candidate/collect";
const statusPath = "/api/v1/candidate/status";
const dlqPath = "/api/v1/admin/dlq";
const runResponse = ApiSuccessResponseSchema(CollectionRunSchema);
const statusResponse = ApiSuccessResponseSchema(CollectionStatusResponseSchema);
const dlqResponse = ApiSuccessResponseSchema(
  CollectionDeadLetterSchema.array(),
);
const secret = "Authorization: Bearer private-redis-token";
const clerkId = (label: string) => `${prefix}-${label}`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: clerkId(label),
    email: null,
    name: null,
  }),
});

function makeApp(
  queuePrefix = prefix,
  url = redisUrl,
  settings: Partial<typeof config> = {},
) {
  const service = createCollectionService({
    config: collectionConfig.parse({ ...config, ...settings }),
    queuePrefix,
    redisUrl: url,
  });
  const app = express();
  app.use(requestId, express.json());
  app.use("/api/v1/candidate", createCandidateRouter(auth, undefined, service));
  app.use("/api/v1/admin", createAdminRouter(auth, service));
  app.use(errorHandler);
  return app;
}
const app = makeApp();
const authHeader = (label: string) => `Bearer ${label}`;
const post = (label: string, target = app) =>
  request(target).post(collectPath).set("Authorization", authHeader(label));
const poll = (label: string, target = app) =>
  request(target).get(statusPath).set("Authorization", authHeader(label));
const list = (label = "admin", target = app) =>
  request(target).get(dlqPath).set("Authorization", authHeader(label));
const retry = (jobId: string, label = "admin", target = app) =>
  request(target)
    .post(`${dlqPath}/${jobId}/retry`)
    .set("Authorization", authHeader(label));

const producer = new Redis(redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
});
const queue = createCollectionQueue(producer, config, prefix);

beforeAll(async () => {
  await seedDatabase(prisma);
  await prisma.user.create({
    data: { clerkUserId: clerkId("admin"), role: "admin" },
  });
  await prisma.user.create({
    data: { clerkUserId: clerkId("second-admin"), role: "admin" },
  });
  await prisma.user.create({
    data: {
      clerkUserId: clerkId("recruiter"),
      role: "recruiter",
      recruiterProfile: { create: {} },
    },
  });
  await queue.waitUntilReady();
});

afterAll(async () => {
  try {
    await queue.obliterate({ force: true });
    const where = { clerkUserId: { startsWith: prefix } };
    await prisma.auditLog.deleteMany({ where: { actor: where } });
    await prisma.user.deleteMany({ where });
  } finally {
    await queue.close();
    producer.disconnect();
    await prisma.$disconnect();
    await pool.end();
  }
});

async function candidate(
  label: string,
  options: {
    consent?: boolean;
    targetRole?: "sde" | null;
    leetcode?: boolean;
  } = {},
) {
  const user = await prisma.user.create({
    data: {
      clerkUserId: clerkId(label),
      candidateProfile: {
        create: {
          targetRole:
            options.targetRole === undefined ? "sde" : options.targetRole,
          consents: {
            create: {
              purpose: "data_collection",
              granted: options.consent ?? true,
              policyVersion: "1",
            },
          },
          ...(options.leetcode && {
            platformAccounts: {
              create: { platform: "leetcode", handle: "dev" },
            },
          }),
        },
      },
    },
    include: { candidateProfile: true },
  });
  return user.candidateProfile!;
}

async function historicRun(
  id: string,
  status: CollectionStatus = "failed",
  options: {
    queuePrefix?: string;
    startedAt?: Date;
    completedAt?: Date;
    forceRefresh?: boolean;
  } = {},
) {
  const createdAt = new Date(Date.now() - 120_000);
  return prisma.collectionRun.create({
    data: {
      candidateProfileId: id,
      status,
      startedAt: options.startedAt ?? createdAt,
      completedAt: options.completedAt ?? new Date(),
      createdAt,
      errorMessage: secret,
      metadata: {
        rawRequest: secret,
        ...(options.forceRefresh && { forceRefresh: true }),
        pipeline: {
          ...pendingCollectionPipeline(
            options.queuePrefix ?? prefix,
            createdAt,
          ),
          progressPercentage: 100,
          lastFailure: {
            code: "worker_error",
            attempt: 3,
            engineError: secret,
          },
        },
      },
    },
  });
}

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const { error } = ApiErrorResponseSchema.parse(response.body);
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers["x-request-id"]);
  expect(response.text).not.toContain(secret);
}

async function withWorker(
  queuePrefix: string,
  operation: (ctx: {
    onlineApp: typeof app;
    outageApp: typeof app;
    jobQueue: typeof queue;
  }) => Promise<void>,
) {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const control = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    commandTimeout: 1_000,
  });
  const jobQueue = createCollectionQueue(control, config, queuePrefix);
  const runtime = startCollectionWorker({
    client: prisma,
    queue: jobQueue,
    connection,
    control,
    config,
  });
  try {
    await runtime.worker.waitUntilReady();
    await operation({
      onlineApp: makeApp(queuePrefix),
      outageApp: makeApp(queuePrefix, unavailableUrl),
      jobQueue,
    });
  } finally {
    await runtime.close();
    await jobQueue.obliterate({ force: true });
    await jobQueue.close();
    connection.disconnect();
    control.disconnect();
  }
}

describe("candidate collection endpoints", () => {
  it("requires authentication and a candidate account", async () => {
    expectError(await request(app).post(collectPath), 401, "UNAUTHORIZED");
    expectError(await request(app).get(statusPath), 401, "UNAUTHORIZED");
    expectError(await post("admin"), 403, "FORBIDDEN");
    expectError(await poll("recruiter"), 403, "FORBIDDEN");
    expectError(await post("not-onboarded"), 403, "FORBIDDEN");
  });

  it("requires collection consent and a target role before accepting a run", async () => {
    const noConsent = await candidate("no-consent", { consent: false });
    const noRole = await candidate("no-role", { targetRole: null });
    expectError(
      await post("no-consent").send({ forceRefresh: true }),
      403,
      "CONSENT_REQUIRED",
    );
    expectError(await post("no-role"), 409, "CONFLICT");
    expectError(
      await post("no-role").send({ forceRefresh: "yes" }),
      400,
      "VALIDATION_ERROR",
    );
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: { in: [noConsent.id, noRole.id] } },
      }),
    ).toBe(0);
    expect(
      await prisma.collectionTriggerAbuse.count({
        where: { candidateProfileId: { in: [noConsent.id, noRole.id] } },
      }),
    ).toBe(0);
  });

  it("reserves and publishes the caller's run and scopes status to the authenticated profile", async () => {
    const owner = await candidate("owner");
    const neighbor = await candidate("neighbor");
    const empty = await poll("neighbor");
    expect(statusResponse.parse(empty.body).data).toEqual({
      candidateProfileId: neighbor.id,
      collectionStatus: "pending",
      latestRun: null,
      progressPercentage: 0,
      logs: [],
      manualFallbackPlatforms: [],
    });
    const queued = await post("owner").send({
      candidateProfileId: neighbor.id,
      forceRefresh: true,
    });
    expect(queued.status).toBe(202);
    expect(queued.headers["cache-control"]).toBe("no-store");
    const { data } = runResponse.parse(queued.body);
    expect(data).toMatchObject({
      candidateProfileId: owner.id,
      status: "pending",
      metadata: null,
    });
    const job = await queue.getJob(collectionJobId(data.id));
    expect(
      await prisma.collectionRun.findUniqueOrThrow({ where: { id: data.id } }),
    ).toMatchObject({ metadata: { forceRefresh: true } });
    expect(job?.data).toEqual({ collectionRunId: data.id });
    expect(await job?.getState()).toBe("waiting");
    expect(
      await prisma.collectionTriggerAbuse.findUnique({
        where: { candidateProfileId: owner.id },
      }),
    ).toBeNull();

    const own = await poll("owner");
    expect(statusResponse.parse(own.body).data).toMatchObject({
      latestRun: { id: data.id },
      logs: [{ step: "pending" }],
    });
    const snoop = await poll("neighbor").query({
      candidateProfileId: owner.id,
      jobId: job?.id,
    });
    expect(statusResponse.parse(snoop.body).data.latestRun).toBeNull();
    expect(snoop.text).not.toContain(data.id);
  });

  it.each(["done", "failed"] as const)(
    "admits one fresh submission after a %s run and keeps its history intact",
    async (status) => {
      const label = `fresh-${status}`;
      const profile = await candidate(label);
      const previous = await historicRun(profile.id, status);
      const before = await prisma.collectionRun.update({
        where: { id: previous.id },
        data: {
          metadata: {
            pipeline: { queuePrefix: prefix, progressPercentage: 50 },
          },
        },
      });
      await prisma.candidateProfile.update({
        where: { id: profile.id },
        data: { collectionStatus: "scanning" },
      });
      const prior = statusResponse.parse((await poll(label)).body).data;
      expect(prior).toMatchObject({
        latestRun: { id: before.id, status },
        collectionStatus: status,
        progressPercentage: 100,
      });
      const results = await Promise.all([post(label), post(label)]);
      expect(results.map((r) => r.status).sort()).toEqual([202, 409]);
      const fresh = runResponse.parse(
        results.find((r) => r.status === 202)!.body,
      ).data;
      expect(fresh.id).not.toBe(before.id);
      expect(await queue.getJob(collectionJobId(fresh.id))).toBeTruthy();
      expect(statusResponse.parse((await poll(label)).body).data).toMatchObject(
        {
          latestRun: { id: fresh.id, status: "pending" },
          progressPercentage: 0,
        },
      );
      expect(
        await prisma.collectionRun.findUnique({ where: { id: before.id } }),
      ).toEqual(before);
    },
  );

  it("reports the outstanding reservation even when a newer attempt failed and Redis is unavailable", async () => {
    const profile = await candidate("outstanding");
    const old = new Date(Date.now() - 240_000);
    const active = await prisma.collectionRun.create({
      data: {
        candidateProfileId: profile.id,
        status: "scanning",
        startedAt: old,
        createdAt: old,
        updatedAt: old,
        metadata: {
          pipeline: {
            ...pendingCollectionPipeline(prefix, old),
            progressPercentage: 50,
          },
        },
      },
    });
    await historicRun(profile.id, "failed");
    const unavailable = makeApp(prefix, unavailableUrl);
    const current = statusResponse.parse(
      (await poll("outstanding", unavailable)).body,
    ).data;
    expect(current).toMatchObject({
      latestRun: { id: active.id, status: "scanning" },
      progressPercentage: 50,
    });
    expect(current.workerOnline).toBeUndefined();
    await post("outstanding", unavailable).expect(409);
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(2);
  });

  it("atomically rejects duplicate concurrent triggers", async () => {
    const profile = await candidate("parallel");
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post("parallel")),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([
      202, 409, 409, 409, 409,
    ]);
    const runs = await prisma.collectionRun.findMany({
      where: { candidateProfileId: profile.id },
    });
    expect(runs).toHaveLength(1);
    expect(await queue.getJob(collectionJobId(runs[0].id))).toBeTruthy();
  });

  it("returns a Retry-After cooldown that forceRefresh cannot bypass", async () => {
    const profile = await candidate("cooldown");
    const startedAt = new Date(Date.now() - 5_000);
    await historicRun(profile.id, "done", { startedAt });
    const response = await post("cooldown").send({ forceRefresh: true });
    expectError(response, 429, "RATE_LIMITED");
    expect(response.body.error.details.retryAt).toBe(
      new Date(startedAt.getTime() + config.cooldownMs).toISOString(),
    );
    expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(1);
  });

  it("uses the reservation time for a run that failed before starting", async () => {
    const profile = await candidate("unstarted");
    const createdAt = new Date(Date.now() - 5_000);
    await prisma.collectionRun.create({
      data: {
        candidateProfileId: profile.id,
        status: "failed",
        createdAt,
        completedAt: new Date(),
      },
    });
    const response = await post("unstarted");
    expectError(response, 429, "RATE_LIMITED");
    expect(response.body.error.details.retryAt).toBe(
      new Date(createdAt.getTime() + config.cooldownMs).toISOString(),
    );
  });

  it("applies one penalty across concurrent triggers and isolates other candidates", async () => {
    const profile = await candidate("parallel-abuse");
    await candidate("parallel-neighbor");
    const secondApp = makeApp();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        post("parallel-abuse", index % 2 ? secondApp : app).send({
          forceRefresh: true,
          ignored: secret,
        }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([
      202, 409, 409, 409, 409, 429, 429, 429,
    ]);
    const conflict = results.find(({ status }) => status === 409)!;
    expect(conflict.body.error.message).toContain("Check collection status");
    expect(conflict.headers["retry-after"]).toBeUndefined();
    const events = await prisma.auditLog.findMany({
      where: { entityId: profile.id, action: collectionPenaltyAction },
    });
    expect(events).toHaveLength(1);
    const penaltyUntil = new Date(
      events[0].createdAt.getTime() + config.abusePenaltyMs,
    ).toISOString();
    expect(events[0].metadata).toEqual({
      reason: "in_progress",
      rejectedCount: config.abuseMaxRejections,
      penaltyUntil,
    });
    for (const result of results.filter(({ status }) => status === 429)) {
      expectError(result, 429, "RATE_LIMITED");
      expect(result.body.error.details).toEqual({ retryAt: penaltyUntil });
      expect(Number(result.headers["retry-after"])).toBeGreaterThan(0);
    }
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(1);
    expect((await post("parallel-neighbor")).status).toBe(202);
  });

  it("expires the rejection window at its configured boundary", async () => {
    const profile = await candidate("abuse-window");
    const target = makeApp(prefix, unavailableUrl, {
      abuseMaxRejections: 2,
      abuseWindowMs: 1_000,
    });
    await prisma.collectionRun.create({
      data: { candidateProfileId: profile.id },
    });
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      expectError(await post("abuse-window", target), 409, "CONFLICT");
      clock.mockReturnValue(now + 1_000);
      expectError(await post("abuse-window", target), 409, "CONFLICT");
      expectError(await post("abuse-window", target), 429, "RATE_LIMITED");
    } finally {
      clock.mockRestore();
    }
  });

  it("counts active and cooldown rejections together and expires the penalty during a Redis outage", async () => {
    const profile = await candidate("abuse-outage");
    const target = makeApp(prefix, unavailableUrl, {
      abuseMaxRejections: 2,
      abusePenaltyMs: 3_000,
      cooldownMs: 1_000,
    });
    const first = await post("abuse-outage", target);
    expect(first.status).toBe(202);
    const { id } = runResponse.parse(first.body).data;
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      expectError(await post("abuse-outage", target), 409, "CONFLICT");
      await prisma.collectionRun.update({
        where: { id },
        data: { status: "done", startedAt: new Date(now) },
      });
      const threshold = await post("abuse-outage", target);
      expectError(threshold, 429, "RATE_LIMITED");
      expect(threshold.body.error.message).toContain(
        "Too many collection attempts",
      );
      expect(threshold.headers["retry-after"]).toBe("3");

      clock.mockReturnValue(now + 2_999);
      const blocked = await post("abuse-outage", target);
      expectError(blocked, 429, "RATE_LIMITED");
      expect(blocked.body.error.details).toEqual(threshold.body.error.details);
      expect(blocked.headers["retry-after"]).toBe("1");
      expect(
        await prisma.auditLog.count({
          where: { entityId: profile.id, action: collectionPenaltyAction },
        }),
      ).toBe(1);

      clock.mockReturnValue(now + 3_000);
      expect((await post("abuse-outage", target)).status).toBe(202);
      expectError(await post("abuse-outage", target), 409, "CONFLICT");
    } finally {
      clock.mockRestore();
    }
  });

  it("returns ordered status events and sanitized progress through consent withdrawal", async () => {
    const profile = await candidate("status", { consent: false });
    const date = new Date(Date.now() - 120_000);
    const stamp = (seconds: number) =>
      new Date(date.getTime() + seconds * 1000).toISOString();
    const run = await prisma.collectionRun.create({
      data: {
        candidateProfileId: profile.id,
        status: "scanning",
        errorMessage: secret,
        triggeredBy: "internal-admin-id",
        metadata: {
          raw: secret,
          pipeline: {
            progressPercentage: 50,
            manualFallbackPlatforms: ["leetcode", "leetcode", "codewars"],
            logs: [
              {
                step: "scanning",
                status: "scanning",
                timestamp: stamp(3),
                message: secret,
              },
              {
                step: "pending",
                status: "pending",
                timestamp: stamp(1),
                message: secret,
              },
              {
                step: "evidence_partial",
                status: "collecting",
                timestamp: stamp(2),
                message: secret,
                platform: "leetcode",
              },
              {
                step: secret,
                status: "collecting",
                timestamp: stamp(2),
                message: secret,
              },
            ],
          },
        },
      },
    });
    const response = await poll("status");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const { data } = statusResponse.parse(response.body);
    expect(data).toMatchObject({
      collectionStatus: "scanning",
      latestRun: {
        id: run.id,
        triggeredBy: null,
        metadata: null,
        errorMessage: null,
      },
      manualFallbackPlatforms: ["leetcode", "codewars"],
      progressPercentage: 50,
    });
    expect(data.logs.map(({ step }) => step)).toEqual([
      "pending",
      "evidence_partial",
      "scanning",
    ]);
    expect(response.text).not.toMatch(/private-redis-token|internal-admin-id/);
  });

  it("executes the published run through the existing worker and exposes its manual fallback", async () => {
    await candidate("live", { leetcode: true });
    await withWorker(`${prefix}-live`, async ({ onlineApp }) => {
      const response = await post("live", onlineApp);
      expect(response.status).toBe(202);
      const id = runResponse.parse(response.body).data.id;
      const finished = await vi.waitFor(
        async () => {
          const { data } = statusResponse.parse(
            (await poll("live", onlineApp)).body,
          );
          expect(data.collectionStatus).toBe("done");
          return data;
        },
        { timeout: 5_000 },
      );
      expect(finished.progressPercentage).toBe(100);
      expect(finished.manualFallbackPlatforms).toEqual(["leetcode"]);
      expect(finished.latestRun?.id).toBe(id);
      expect(
        finished.logs
          .filter(({ step, status }) => step === status)
          .map(({ step }) => step),
      ).toEqual([
        "pending",
        "collecting",
        "scanning",
        "scoring",
        "generating_feedback",
        "done",
      ]);
      expect(
        await prisma.candidateScore.count({ where: { collectionRunId: id } }),
      ).toBe(1);
    });
  });

  it("accepts one durable run during a Redis outage and lets the worker recover it", async () => {
    await candidate("outage");
    await withWorker(`${prefix}-outage`, async ({ outageApp }) => {
      const response = await post("outage", outageApp);
      expect(response.status).toBe(202);
      const data = runResponse.parse(response.body).data;
      expect(data.status).toBe("pending");
      expect(response.text).not.toMatch(/127\.0\.0\.1|ECONNREFUSED/);
      await vi.waitFor(
        async () => {
          const status = statusResponse.parse(
            (await poll("outage", outageApp)).body,
          ).data;
          expect(status.latestRun?.id).toBe(data.id);
          expect(status.collectionStatus).toBe("done");
        },
        { timeout: 5_000 },
      );
    });
  });
});

describe("administrative collection DLQ", () => {
  it("restricts listing and retries to administrators", async () => {
    await candidate("dlq-candidate");
    expectError(await request(app).get(dlqPath), 401, "UNAUTHORIZED");
    expectError(await list("dlq-candidate"), 403, "FORBIDDEN");
    expectError(await retry("missing", "recruiter"), 403, "FORBIDDEN");
    expectError(
      await request(app).post(`${dlqPath}/missing/retry`),
      401,
      "UNAUTHORIZED",
    );
  });

  it("paginates durable failed jobs and strips failure internals even with Redis unavailable", async () => {
    const profile = await candidate("dlq-list");
    const listingPrefix = `${prefix}-listing`;
    const older = await historicRun(profile.id, "failed", {
      queuePrefix: listingPrefix,
      completedAt: new Date(Date.now() - 40_000),
    });
    const newer = await historicRun(profile.id, "failed", {
      queuePrefix: listingPrefix,
    });
    await historicRun(profile.id, "failed");
    await historicRun(profile.id, "done", { queuePrefix: listingPrefix });
    const outageApp = makeApp(listingPrefix, unavailableUrl);
    const response = await list("admin", outageApp).query({ limit: 1 });
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const parsed = dlqResponse.parse(response.body);
    expect(parsed.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
    expect(parsed.data).toMatchObject([
      {
        jobId: collectionJobId(newer.id),
        collectionRunId: newer.id,
        status: "failed",
        failure: { code: "worker_error", attempt: 3 },
      },
    ]);
    expect(response.text).not.toMatch(
      /private-redis-token|engineError|rawRequest/,
    );
    const next = await list("admin", outageApp).query({ page: 2, limit: 1 });
    expect(dlqResponse.parse(next.body).data[0].collectionRunId).toBe(older.id);
  });

  it("checks that the job is failed, owned by the queue, and still eligible for collection", async () => {
    const profile = await candidate("retry-eligibility", { consent: false });
    const old = await historicRun(profile.id);
    const done = await historicRun(profile.id, "done");
    const other = await historicRun(profile.id, "failed", {
      queuePrefix: "other-queue",
    });
    expectError(await retry(collectionJobId(done.id)), 404, "NOT_FOUND");
    expectError(await retry(collectionJobId(other.id)), 404, "NOT_FOUND");
    expectError(await retry("unknown"), 404, "NOT_FOUND");
    expectError(await retry(collectionJobId(old.id)), 403, "CONSENT_REQUIRED");

    await prisma.candidateConsent.updateMany({
      where: { candidateProfileId: profile.id },
      data: { granted: true },
    });
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { targetRole: null },
    });
    expectError(await retry(collectionJobId(old.id)), 409, "CONFLICT");
    await prisma.user.update({
      where: { id: profile.userId },
      data: { role: "recruiter" },
    });
    expectError(await retry(collectionJobId(old.id)), 403, "FORBIDDEN");
    expect(await prisma.auditLog.count({ where: { entityId: old.id } })).toBe(
      0,
    );
  });

  it("honors the candidate cooldown and active run reservation on an admin retry", async () => {
    const profile = await candidate("retry-limits");
    const failed = await historicRun(profile.id, "failed", {
      startedAt: new Date(),
    });
    expectError(await retry(collectionJobId(failed.id)), 429, "RATE_LIMITED");
    await prisma.collectionRun.update({
      where: { id: failed.id },
      data: { startedAt: new Date(Date.now() - 65_000) },
    });
    await prisma.collectionRun.create({
      data: { candidateProfileId: profile.id },
    });
    expectError(await retry(collectionJobId(failed.id)), 409, "CONFLICT");
  });

  it("creates one replay across concurrent admins and preserves the original failure history", async () => {
    const profile = await candidate("retry-once");
    const old = await historicRun(profile.id, "failed", { forceRefresh: true });
    const [left, right] = await Promise.all([
      retry(collectionJobId(old.id), "second-admin"),
      retry(collectionJobId(old.id)),
    ]);
    expect([left.status, right.status]).toEqual([202, 202]);
    const newRun = runResponse.parse(left.body).data;
    expect(runResponse.parse(right.body).data.id).toBe(newRun.id);
    expect(newRun.id).not.toBe(old.id);
    expect(
      await prisma.collectionRun.findUniqueOrThrow({
        where: { id: newRun.id },
      }),
    ).toMatchObject({ metadata: { retryOf: old.id, forceRefresh: true } });
    expect(
      await prisma.collectionRun.findUniqueOrThrow({ where: { id: old.id } }),
    ).toEqual(old);
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(2);
    const history = await prisma.auditLog.findMany({
      where: { entityId: old.id },
      include: { actor: true },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      action: "admin.collection_job_retried",
      entityType: "CollectionRun",
      metadata: { jobId: collectionJobId(old.id), retryRunId: newRun.id },
    });
    expect([clerkId("admin"), clerkId("second-admin")]).toContain(
      history[0].actor?.clerkUserId,
    );
    expect((await queue.getJob(collectionJobId(newRun.id)))?.data).toEqual({
      collectionRunId: newRun.id,
    });
    await prisma.candidateConsent.updateMany({
      where: { candidateProfileId: profile.id },
      data: { granted: false },
    });
    expectError(await retry(collectionJobId(old.id)), 403, "CONSENT_REQUIRED");
  });

  it("records a retry once when Redis is unavailable and republishes the same run later", async () => {
    const profile = await candidate("retry-outage");
    const queuePrefix = `${prefix}-retry-outage`;
    const old = await historicRun(profile.id, "failed", { queuePrefix });
    await withWorker(queuePrefix, async ({ outageApp }) => {
      const response = await retry(collectionJobId(old.id), "admin", outageApp);
      expect(response.status).toBe(202);
      const replay = runResponse.parse(response.body).data;
      expect(replay.status).toBe("pending");
      await vi.waitFor(
        async () => {
          const { data } = statusResponse.parse(
            (await poll("retry-outage", outageApp)).body,
          );
          expect(data.latestRun?.id).toBe(replay.id);
          expect(data.collectionStatus).toBe("done");
        },
        { timeout: 5_000 },
      );
      const again = await retry(collectionJobId(old.id), "admin", outageApp);
      expect(runResponse.parse(again.body).data.id).toBe(replay.id);
      expect(await prisma.auditLog.count({ where: { entityId: old.id } })).toBe(
        1,
      );
    });
  });
});

it("transitions on the configured rejection and keeps a fixed penalty deadline", async () => {
  const label = "custom-transition";
  await candidate(label);
  const target = makeApp(prefix, redisUrl, { abuseMaxRejections: 3 });
  const submit = () => post(label, target).send({});
  await submit().expect(202);
  for (let i = 0; i < 2; i++) {
    const conflict = await submit().expect(409);
    expect(conflict.body.error.message).toContain("already in progress");
  }
  const limited = await submit().expect(429);
  expect(limited.body.error.message).toContain("Too many collection attempts");
  const again = await submit().expect(429);
  expect(again.body.error.details.retryAt).toBe(
    limited.body.error.details.retryAt,
  );
});
