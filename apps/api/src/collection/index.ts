import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import type Redis from "ioredis";
import type { CollectionEventLog, CollectionStatus } from "@devrank/contracts";
import type { CollectionConfig } from "./config";
import type { Prisma } from "../generated/prisma/client";

export {
  collectionConfig,
  configFromEnv,
  type CollectionConfig,
} from "./config";

export { cacheConfigFromEnv, type EvidenceCacheTtls } from "./cachePolicy";

export const collectionQueueName = "candidate-collection";
export const collectionQueuePrefix = "devrank";
export type CollectionJob = { collectionRunId: string };
export type CollectionQueue = Queue<CollectionJob, void, "collect">;

export function collectionJobId(id: string) {
  const digest = createHash("sha256")
    .update(JSON.stringify([id]))
    .digest("hex");
  return `run-${digest}`;
}

export function createCollectionQueue(
  connection: Redis,
  config: CollectionConfig,
  prefix = collectionQueuePrefix,
): CollectionQueue {
  return new Queue<CollectionJob, void, "collect">(collectionQueueName, {
    connection,
    prefix,
    defaultJobOptions: {
      attempts: config.attempts,
      backoff: { type: "collection-retry", delay: config.backoffMs },
      removeOnComplete: { age: 86_400, count: 10_000 },
      removeOnFail: { age: 7 * 86_400, count: 10_000 },
    },
  });
}

export function publishCollectionRun(
  queue: CollectionQueue,
  id: string,
  retryAt?: string,
) {
  const delay = retryAt ? Math.max(0, Date.parse(retryAt) - Date.now()) : 0;
  return queue.add(
    "collect",
    { collectionRunId: id },
    { jobId: collectionJobId(id), delay },
  );
}

export const collectionProgress: Record<CollectionStatus, number> = {
  pending: 0,
  collecting: 20,
  scanning: 50,
  scoring: 75,
  generating_feedback: 90,
  done: 100,
  failed: 100,
};

export function pendingCollectionEvent(createdAt: Date): CollectionEventLog {
  return {
    step: "pending",
    status: "pending",
    message: "Collection queued.",
    platform: null,
    timestamp: createdAt.toISOString(),
  };
}

export function pendingCollectionPipeline(
  queuePrefix: string,
  createdAt: Date,
) {
  return {
    queuePrefix,
    progressPercentage: collectionProgress.pending,
    logs: [pendingCollectionEvent(createdAt)],
    checkpoints: {},
    manualFallbackPlatforms: [],
  };
}

export async function collectionCooldownUntil(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  cooldownMs: number,
  options: { excludeRunId?: string; includeUnstarted?: boolean } = {},
) {
  if (!cooldownMs) return null;
  const { excludeRunId, includeUnstarted } = options;
  const now = Date.now();
  const cutoff = new Date(now - cooldownMs);
  const prior = await tx.collectionRun.findFirst({
    where: {
      candidateProfileId,
      ...(excludeRunId && { id: { not: excludeRunId } }),
      startedAt: { gt: cutoff },
    },
    orderBy: { startedAt: "desc" },
    select: { startedAt: true },
  });
  // Admission also counts reservations that reached a terminal state before starting.
  const unstarted = includeUnstarted
    ? await tx.collectionRun.findFirst({
        where: {
          candidateProfileId,
          ...(excludeRunId && { id: { not: excludeRunId } }),
          status: { in: ["done", "failed"] },
          startedAt: null,
          createdAt: { gt: cutoff },
        },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      })
    : null;
  const lastAttempt = Math.max(
    prior?.startedAt?.getTime() ?? -Infinity,
    unstarted?.createdAt.getTime() ?? -Infinity,
  );
  const retryAt = lastAttempt + cooldownMs;
  return retryAt > Date.now() ? new Date(retryAt) : null;
}

export {
  announceWorkerCapabilities,
  readWorkerCapabilities,
} from "./workerCapabilities";
