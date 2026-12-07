import {
  CollectionEventLogSchema,
  CollectionFailureCodeSchema,
  CollectionFailureSchema,
  IdSchema,
  PlatformSchema,
  type TriggerCollectionRun,
} from "@devrank/contracts";
import Redis from "ioredis";
import { z } from "zod";
import {
  collectionCooldownUntil,
  collectionJobId,
  collectionProgress,
  collectionQueuePrefix,
  configFromEnv,
  createCollectionQueue,
  pendingCollectionPipeline,
  publishCollectionRun,
  type CollectionConfig,
} from "../collection";
import { prisma } from "../db";
import type { CollectionRun, Prisma } from "../generated/prisma/client";
import { readOperationalMetrics } from "./adminMetrics";
import {
  requireCandidateDataCollectionConsent,
  withCandidateDataCollectionConsent,
} from "./candidateConsents";
import { withCandidateProfile } from "./candidateProfiles";

const notFound = () =>
  Object.assign(new Error("Collection job not found"), { status: 404 });
const retryAction = "admin.collection_job_retried";

const eventMessages = {
  pending: "Collection queued.",
  collecting: "Collecting platform evidence.",
  scanning: "Scanning repositories and verifying deployments.",
  scoring: "Scoring collected evidence.",
  generating_feedback: "Generating deterministic feedback.",
  done: "Collection completed.",
  failed: "Collection failed.",
  evidence_partial: "A source returned incomplete evidence.",
  evidence_saved: "Evidence recorded.",
  retry_scheduled: "Collection will retry.",
} as const;

const pipelineSchema = z.object({
  progressPercentage: z.number().min(0).max(100).optional().catch(undefined),
  logs: z.array(z.unknown()).optional().catch(undefined),
  manualFallbackPlatforms: z.array(PlatformSchema).optional().catch(undefined),
  lastFailure: CollectionFailureSchema.optional().catch(undefined),
});

function readPipeline(run: CollectionRun) {
  const metadata = z
    .object({ pipeline: pipelineSchema.optional() })
    .safeParse(run.metadata).data;
  return metadata?.pipeline;
}

function publicFailure(run: CollectionRun) {
  const code = CollectionFailureCodeSchema.safeParse(run.errorMessage);
  return (
    readPipeline(run)?.lastFailure ?? { code: code.data ?? "worker_error" }
  );
}

export function serializeCollectionRun(run: CollectionRun) {
  return {
    id: run.id,
    candidateProfileId: run.candidateProfileId,
    status: run.status,
    triggeredBy: null,
    metadata: null,
    errorMessage: run.status === "failed" ? publicFailure(run).code : null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
  };
}

async function requireEligibleCandidate(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
) {
  const profile = await tx.candidateProfile.findUniqueOrThrow({
    where: { id: candidateProfileId },
    select: { targetRole: true, user: { select: { role: true } } },
  });
  if (profile.user.role !== "candidate")
    throw Object.assign(new Error("The account is ineligible for collection"), {
      status: 403,
    });
  if (!profile.targetRole)
    throw Object.assign(
      new Error("Select a target role before collecting evidence"),
      { status: 409 },
    );
}

async function reserveRun(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  actorUserId: string,
  queuePrefix: string,
  config: CollectionConfig,
  metadata: Prisma.InputJsonObject = {},
) {
  const active = await tx.collectionRun.findFirst({
    where: { candidateProfileId, status: { notIn: ["done", "failed"] } },
    select: { id: true },
  });
  if (active)
    throw Object.assign(new Error("A collection run is already in progress"), {
      status: 409,
    });
  const cooldownUntil = await collectionCooldownUntil(
    tx,
    candidateProfileId,
    config.cooldownMs,
  );
  if (cooldownUntil)
    throw Object.assign(new Error("Collection cooldown is active"), {
      status: 429,
      code: "RATE_LIMITED",
      retryAt: cooldownUntil,
    });

  const createdAt = new Date();
  const run = await tx.collectionRun.create({
    data: {
      candidateProfileId,
      triggeredBy: actorUserId,
      createdAt,
      metadata: {
        ...metadata,
        pipeline: pendingCollectionPipeline(queuePrefix, createdAt),
      },
    },
  });
  await tx.candidateProfile.update({
    where: { id: candidateProfileId },
    data: { collectionStatus: "pending" },
  });
  return run;
}

export function createCollectionService(
  options: {
    config?: CollectionConfig;
    queuePrefix?: string;
    redisUrl?: string;
  } = {},
) {
  const queuePrefix = options.queuePrefix ?? collectionQueuePrefix;
  const failed = {
    status: "failed",
    metadata: { path: ["pipeline", "queuePrefix"], equals: queuePrefix },
  } satisfies Prisma.CollectionRunWhereInput;
  const config = () => options.config ?? configFromEnv();

  async function dispatch(run: CollectionRun, settings: CollectionConfig) {
    if (run.status !== "pending") return;
    let redis: Redis | undefined;
    let queue: ReturnType<typeof createCollectionQueue> | undefined;
    try {
      redis = new Redis(
        options.redisUrl ?? process.env.REDIS_URL ?? "redis://127.0.0.1:56379",
        {
          lazyConnect: true,
          connectTimeout: 1_000,
          commandTimeout: 1_000,
          maxRetriesPerRequest: 0,
          retryStrategy: () => null,
        },
      );
      redis.on("error", () => {});
      await redis.connect();
      queue = createCollectionQueue(redis, settings, queuePrefix);
      queue.on("error", () => {});
      await publishCollectionRun(queue, run.id);
    } catch {
      // The worker republishes durable queue intent after Redis becomes available.
    } finally {
      redis?.disconnect();
      await queue?.close().catch(() => {});
    }
  }

  return {
    operationalMetrics: () => readOperationalMetrics(queuePrefix),

    async trigger(userId: string, input: TriggerCollectionRun) {
      const settings = config();
      const run = await withCandidateDataCollectionConsent(
        userId,
        async (tx, id) => {
          await requireEligibleCandidate(tx, id);
          return reserveRun(tx, id, userId, queuePrefix, settings, {
            forceRefresh: input.forceRefresh,
          });
        },
      );
      await dispatch(run, settings);
      return serializeCollectionRun(run);
    },

    async status(userId: string) {
      const profile = await prisma.candidateProfile.findUnique({
        where: { userId },
        select: {
          id: true,
          collectionRuns: {
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
          },
        },
      });
      if (!profile)
        throw Object.assign(new Error("Candidate profile not found"), {
          status: 404,
        });
      const run = profile.collectionRuns[0];
      const pipeline = run && readPipeline(run);
      const logs = (pipeline?.logs ?? [])
        .flatMap((entry) => {
          const parsed = CollectionEventLogSchema.safeParse(entry);
          if (
            !parsed.success ||
            !Object.hasOwn(eventMessages, parsed.data.step)
          )
            return [];
          const event = parsed.data;
          return [
            {
              ...event,
              message: eventMessages[event.step as keyof typeof eventMessages],
            },
          ];
        })
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      return {
        candidateProfileId: profile.id,
        collectionStatus: run?.status ?? "pending",
        latestRun: run ? serializeCollectionRun(run) : null,
        progressPercentage:
          pipeline?.progressPercentage ??
          collectionProgress[run?.status ?? "pending"],
        logs,
        manualFallbackPlatforms: [
          ...new Set(pipeline?.manualFallbackPlatforms ?? []),
        ],
      };
    },

    async deadLetters(page: number, limit: number) {
      return prisma.$transaction(
        async (tx) => {
          const total = await tx.collectionRun.count({ where: failed });
          const skip = (page - 1) * limit;
          const rows =
            skip < total
              ? await tx.collectionRun.findMany({
                  where: failed,
                  orderBy: [
                    { completedAt: { sort: "desc", nulls: "last" } },
                    { id: "desc" },
                  ],
                  skip,
                  take: limit,
                })
              : [];
          return {
            total,
            entries: rows.map((run) => ({
              jobId: collectionJobId(run.id),
              collectionRunId: run.id,
              candidateProfileId: run.candidateProfileId,
              status: "failed" as const,
              createdAt: run.createdAt.toISOString(),
              completedAt: run.completedAt?.toISOString() ?? null,
              failure: publicFailure(run),
            })),
          };
        },
        { isolationLevel: "RepeatableRead" },
      );
    },

    async retry(actorUserId: string, jobId: string) {
      const settings = config();
      // Reconstruct the stable queue ID from the existing run even after Redis retention removes the job.
      const [source] = await prisma.$queryRaw<{ id: string; userId: string }[]>`
        SELECT run."id", profile."userId"
        FROM "CollectionRun" run
        JOIN "CandidateProfile" profile ON profile."id" = run."candidateProfileId"
        WHERE run."status" = 'failed'
          AND run."metadata" #>> '{pipeline,queuePrefix}' = ${queuePrefix}
          AND 'run-' || encode(sha256(convert_to(json_build_array(run."id")::text, 'UTF8')), 'hex') = ${jobId}
      `;
      if (!source) throw notFound();
      const run = await withCandidateProfile(source.userId, async (tx, id) => {
        const original = await tx.collectionRun.findFirst({
          where: { ...failed, id: source.id, candidateProfileId: id },
          select: { id: true, metadata: true },
        });
        if (!original) throw notFound();
        await requireCandidateDataCollectionConsent(tx, id);
        await requireEligibleCandidate(tx, id);
        const audit = await tx.auditLog.findFirst({
          where: {
            entityType: "CollectionRun",
            entityId: original.id,
            action: retryAction,
          },
          select: { metadata: true },
        });
        if (audit) {
          const entry = z
            .object({ retryRunId: IdSchema })
            .safeParse(audit.metadata);
          if (!entry.success)
            throw new Error("Invalid collection replay audit record");
          return tx.collectionRun.findFirstOrThrow({
            where: { id: entry.data.retryRunId, candidateProfileId: id },
          });
        }

        const retry = await reserveRun(
          tx,
          id,
          actorUserId,
          queuePrefix,
          settings,
          {
            retryOf: original.id,
            ...(z
              .object({ forceRefresh: z.literal(true) })
              .safeParse(original.metadata).success && { forceRefresh: true }),
          },
        );
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: retryAction,
            entityType: "CollectionRun",
            entityId: original.id,
            metadata: { jobId, retryRunId: retry.id },
          },
        });
        return retry;
      });
      await dispatch(run, settings);
      return serializeCollectionRun(run);
    },
  };
}

export const collectionService = createCollectionService();
