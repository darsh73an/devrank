import { recordRejection } from "./operationMetrics";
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
import { readWorkerFleet } from "../collection/workerCapabilities";
import type { CollectionRun, Prisma } from "../generated/prisma/client";
import { readOperationalMetrics } from "./adminMetrics";
import {
  requireCandidateDataCollectionConsent,
  withCandidateDataCollectionConsent,
} from "./candidateConsents";
import { withCandidateProfile } from "./candidateProfiles";
import { collectionTriggerPenalty } from "./collectionTriggerAbuse";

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

const activeRun = {
  status: { notIn: ["done", "failed"] },
} satisfies Prisma.CollectionRunWhereInput;

async function collectionAdmissionBlock(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  config: CollectionConfig,
) {
  const active = await tx.collectionRun.findFirst({
    where: { candidateProfileId, ...activeRun },
    select: { id: true },
  });
  if (active) return { reason: "in_progress" } as const;
  const retryAt = await collectionCooldownUntil(
    tx,
    candidateProfileId,
    config.cooldownMs,
    { includeUnstarted: true },
  );
  return retryAt ? ({ reason: "cooldown", retryAt } as const) : null;
}

type AdmissionBlock = NonNullable<
  Awaited<ReturnType<typeof collectionAdmissionBlock>>
>;

function admissionError(block: AdmissionBlock) {
  if (block.reason === "in_progress")
    return Object.assign(
      new Error(
        "A collection run is already in progress. Check collection status and retry after it finishes.",
      ),
      { status: 409 },
    );
  return Object.assign(new Error("Collection cooldown is active"), {
    status: 429,
    retryAt: block.retryAt,
  });
}

async function reserveRun(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  actorUserId: string,
  queuePrefix: string,
  metadata: Prisma.InputJsonObject,
) {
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
      const result = await withCandidateDataCollectionConsent(
        userId,
        async (tx, id) => {
          await requireEligibleCandidate(tx, id);
          const block = await collectionAdmissionBlock(tx, id, settings);
          const penaltyUntil = await collectionTriggerPenalty(
            tx,
            id,
            userId,
            settings,
            block?.reason,
          );
          if (penaltyUntil) {
            const retryAt =
              block?.reason === "cooldown" && block.retryAt > penaltyUntil
                ? block.retryAt
                : penaltyUntil;
            return {
              error: Object.assign(new Error("Too many collection attempts"), {
                status: 429,
                code: "COLLECTION_TRIGGER_PENALTY",
                retryAt,
              }),
            };
          }
          if (block) return { error: admissionError(block) };
          return {
            run: await reserveRun(tx, id, userId, queuePrefix, {
              forceRefresh: input.forceRefresh,
            }),
          };
        },
      );
      // Commit rejection counters and penalty events before returning the HTTP error.
      if (result.error) {
        recordRejection(
          result.error.status === 409
            ? "COLLECTION_ACTIVE"
            : "code" in result.error
              ? "COLLECTION_PENALTY"
              : "COLLECTION_COOLDOWN",
        );
        throw result.error;
      }
      const { run } = result;
      await dispatch(run, settings);
      return serializeCollectionRun(run);
    },

    async status(userId: string) {
      // Show the same reservation that blocks admission, even if a newer
      // attempt finished first. Read both choices in one database snapshot.
      const { candidateProfileId, run } = await prisma.$transaction(
        async (tx) => {
          const profile = await tx.candidateProfile.findUnique({
            where: { userId },
            select: { id: true },
          });
          if (!profile)
            throw Object.assign(new Error("Candidate profile not found"), {
              status: 404,
            });
          const where = { candidateProfileId: profile.id };
          const orderBy = [
            { createdAt: "desc" },
            { id: "desc" },
          ] satisfies Prisma.CollectionRunOrderByWithRelationInput[];
          const run =
            (await tx.collectionRun.findFirst({
              where: { ...where, ...activeRun },
              orderBy,
            })) ?? (await tx.collectionRun.findFirst({ where, orderBy }));
          return { candidateProfileId: profile.id, run };
        },
        { isolationLevel: "RepeatableRead" },
      );
      const terminal = run?.status === "done" || run?.status === "failed";
      // A heartbeat is diagnostic only. Its absence cannot release a reservation.
      const workerOnline =
        run &&
        !terminal &&
        Date.now() - run.updatedAt.getTime() >= config().lockMs
          ? await readWorkerFleet(options.redisUrl).then(
              (fleet) => fleet.online,
              () => undefined,
            )
          : undefined;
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
        candidateProfileId,
        workerOnline,
        collectionStatus: run?.status ?? "pending",
        latestRun: run ? serializeCollectionRun(run) : null,
        progressPercentage: terminal
          ? collectionProgress[run.status]
          : (pipeline?.progressPercentage ??
            collectionProgress[run?.status ?? "pending"]),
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

        const block = await collectionAdmissionBlock(tx, id, settings);
        if (block) throw admissionError(block);
        const retry = await reserveRun(tx, id, actorUserId, queuePrefix, {
          retryOf: original.id,
          ...(z
            .object({ forceRefresh: z.literal(true) })
            .safeParse(original.metadata).success && { forceRefresh: true }),
        });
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
