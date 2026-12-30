import { IdSchema, type CollectionStatus } from "@devrank/contracts";
import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq";
import {
  collectionJobId,
  collectionQueueName,
  collectionQueuePrefix,
  publishCollectionRun,
  type CollectionJob as Payload,
  type CollectionQueue,
} from "@devrank/api/collection";
import type Redis from "ioredis";
import type { CodeAnalysis } from "../code-analysis/review";
import { reviewCollectionRepositories } from "../code-analysis/run";
import type { OpenAIFeedback } from "../scoring/openAIFeedback";
import {
  scoreCollectionRun,
  getCandidateFeedback,
} from "../scoring/persistence";
import type { Prisma, PrismaClient } from "../prisma";
import type { CollectionConfig } from "./config";
import {
  cacheConfigFromEnv,
  createEvidenceCache,
  digest,
  type EvidenceCacheTtls,
} from "./cache";
import {
  createEvidenceCollection,
  type CollectionTransports,
} from "./evidence";
import {
  CollectionStopped,
  failureSchema,
  RetryCollection,
  type Failure,
} from "./failures";
import { acquireCandidateLease, LeaseLost } from "./lease";
import {
  createCollectionState,
  isTerminal,
  readCollectionState,
} from "./state";
import { createCollectionTransport } from "./transport";

export {
  collectionQueueName,
  createCollectionQueue,
} from "@devrank/api/collection";

/** Publish a persisted run from a trusted producer. Its ID is stable across publish retries. */
export async function enqueueCollectionRun(
  client: PrismaClient,
  queue: CollectionQueue,
  collectionRunId: string,
) {
  const id = IdSchema.parse(collectionRunId);
  const { candidateProfileId, metadata, status } =
    await client.collectionRun.findUniqueOrThrow({
      where: { id },
      select: { candidateProfileId: true, metadata: true, status: true },
    });
  await createCollectionState(client, {
    candidateProfileId,
    collectionRunId: id,
  }).initializePending(queue.opts.prefix ?? collectionQueuePrefix);
  return publishCollectionRun(
    queue,
    id,
    readCollectionState(metadata, status).state.lastFailure?.retryAt,
  );
}

export function startCollectionWorker(options: {
  client: PrismaClient;
  queue: CollectionQueue;
  connection: Redis;
  control: Redis;
  cacheRedis?: Redis;
  cacheTtls?: EvidenceCacheTtls;
  config: CollectionConfig;
  transports?: CollectionTransports;
  openAI?: OpenAIFeedback;
  codeAnalysis?: CodeAnalysis;
  onError?: (
    code: "worker_error" | "reconciliation_error" | "lease_release_error",
  ) => void;
}) {
  const {
    client,
    queue,
    connection,
    control,
    cacheRedis = control,
    cacheTtls = cacheConfigFromEnv(),
    config,
    transports = {},
    openAI,
    codeAnalysis,
    onError = () => {},
  } = options;
  const queuePrefix = queue.opts.prefix ?? collectionQueuePrefix;
  const prefix = `${queuePrefix}:${collectionQueueName}`;
  const acquireLease = (candidateProfileId: string) =>
    acquireCandidateLease(
      control,
      `${prefix}:candidate:${digest(candidateProfileId)}`,
      config.lockMs,
    );

  async function process(
    job: Job<Payload, void, "collect">,
    token?: string,
    workerSignal?: AbortSignal,
  ) {
    const parsed = IdSchema.safeParse(job.data?.collectionRunId);
    if (!parsed.success || job.id !== collectionJobId(parsed.data) || !token)
      throw new UnrecoverableError("invalid_job");
    const collectionRunId = parsed.data;
    let attempt = job.attemptsMade + 1;

    async function deferForLease(): Promise<never> {
      try {
        await job.moveToDelayed(
          Date.now() + Math.max(50, Math.floor(config.lockMs / 3)),
          token,
        );
      } catch {
        throw new RetryCollection({ code: "worker_error", attempt });
      }
      throw new DelayedError();
    }

    const initial = await client.collectionRun.findUnique({
      where: { id: collectionRunId },
      select: { candidateProfileId: true, status: true, metadata: true },
    });
    if (!initial || isTerminal(initial.status)) return;
    if (
      readCollectionState(initial.metadata, initial.status).state
        .queuePrefix !== queuePrefix
    )
      throw new UnrecoverableError("invalid_job");
    const { candidateProfileId } = initial;
    const scope = { collectionRunId, candidateProfileId };
    const lease = await acquireLease(candidateProfileId);
    if (!lease) return deferForLease();
    const signal = workerSignal
      ? AbortSignal.any([workerSignal, lease.signal])
      : lease.signal;
    async function assertActive() {
      if (signal.aborted) throw new LeaseLost();
      await lease!.assertActive();
    }
    const state = createCollectionState(client, scope, assertActive);
    let hasRetry = attempt < (job.opts.attempts ?? 1);
    const assertPhase =
      (expected: CollectionStatus) => async (tx: Prisma.TransactionClient) => {
        await assertActive();
        const run = await tx.collectionRun.findFirst({
          where: { id: collectionRunId, candidateProfileId },
          select: { status: true },
        });
        if (run?.status !== expected) throw new LeaseLost();
      };

    try {
      const run =
        (await state.begin(config.cooldownMs)) ?? (await state.read());
      if (!run || isTerminal(run.status)) return;
      const { state: checkpoint } = readCollectionState(
        run.metadata,
        run.status,
      );
      attempt = Math.max(attempt, (checkpoint.failedAttempts ?? 0) + 1);
      hasRetry = attempt < (job.opts.attempts ?? 1);
      let phase = run.status;
      let scoreId = checkpoint.scoreId;

      async function enterScanning() {
        if (phase !== "collecting") return;
        await state.advance("collecting", "scanning");
        phase = "scanning";
      }

      const refresh =
        phase === "collecting" ||
        phase === "scanning" ||
        !!codeAnalysis?.maxRepositories
          ? await client.collectionRun.findFirst({
              where: {
                candidateProfileId,
                startedAt: { not: null },
                metadata: { path: ["forceRefresh"], equals: true },
              },
              orderBy: [{ startedAt: "desc" }, { id: "desc" }],
              select: { id: true },
            })
          : null;
      const grant = await state.consentRevision();
      const cache = createEvidenceCache(
        cacheRedis,
        prefix,
        candidateProfileId,
        JSON.stringify([refresh?.id, grant.id, grant.updatedAt]),
        cacheTtls,
        state.checkConsent,
      );
      const evidence = createEvidenceCollection({
        client,
        scope,
        state,
        cache,
        codeSampleLimits: codeAnalysis?.maxRepositories
          ? codeAnalysis.limits
          : undefined,
        transports,
        checkpoints: checkpoint.checkpoints,
        hasRetry,
        signal,
        transport: createCollectionTransport(
          control,
          prefix,
          state.checkConsent,
          signal,
        ),
        onScanStart: enterScanning,
      });
      function scheduleEvidenceRetry() {
        const [next] = evidence.retryFailures.sort(
          (a, b) =>
            (Date.parse(b.issue.retryAt ?? "") || 0) -
            (Date.parse(a.issue.retryAt ?? "") || 0),
        );
        if (next)
          throw new RetryCollection({
            code: "upstream_retry",
            ...next,
            retryAt: next.issue.retryAt,
            attempt,
          });
      }

      if (phase === "collecting") {
        await evidence.coding();
        scheduleEvidenceRetry();
      }
      if (phase === "collecting" || phase === "scanning") {
        await evidence.repositories();
        await enterScanning();
        await evidence.deployments();
        scheduleEvidenceRetry();
        await state.advance("scanning", "scoring");
        phase = "scoring";
      }
      if (phase === "scoring") {
        const score = await scoreCollectionRun(
          client,
          candidateProfileId,
          collectionRunId,
          assertPhase("scoring"),
        );
        scoreId = score.id;
        await state.advance("scoring", "generating_feedback", score.id);
        phase = "generating_feedback";
      }
      if (phase === "generating_feedback") {
        if (!scoreId) throw new Error("Missing score checkpoint");
        let advisory;
        let advisoryUnavailable = false;
        try {
          await getCandidateFeedback(client, candidateProfileId, scoreId, {
            assertActive: assertPhase("generating_feedback"),
            collectionRunId,
            openAI,
            signal,
          });
          advisory =
            codeAnalysis &&
            (await reviewCollectionRepositories({
              client,
              scope,
              scoreId,
              service: codeAnalysis,
              cache,
              checkConsent: state.checkConsent,
              signal,
            }));
        } catch (error) {
          if (
            signal.aborted ||
            error instanceof LeaseLost ||
            error instanceof CollectionStopped ||
            error instanceof RetryCollection ||
            hasRetry
          )
            throw error;
          // Only an exhausted advisory step may degrade. Finalization checks
          // consent, lease, phase and the scoped deterministic checkpoint again.
          advisoryUnavailable = true;
          onError("worker_error");
        }
        await state.advance(
          "generating_feedback",
          "done",
          undefined,
          advisory,
          advisoryUnavailable,
        );
      }
    } catch (error) {
      if (signal.aborted || error instanceof LeaseLost) return deferForLease();
      let failure: Failure =
        error instanceof CollectionStopped || error instanceof RetryCollection
          ? { ...error.failure, attempt }
          : { code: "worker_error", attempt };

      // Day 17 also checks consent inside its score and feedback transactions.
      if (failure.code === "worker_error") {
        try {
          await state.checkConsent();
        } catch (checkError) {
          if (checkError instanceof CollectionStopped)
            failure = { ...checkError.failure, attempt };
        }
      }
      const terminal =
        !hasRetry ||
        failure.code === "consent_required" ||
        error instanceof CollectionStopped;
      try {
        if (terminal) await state.fail(failure);
        else await state.retry(failure);
      } catch (persistError) {
        if (persistError instanceof LeaseLost || signal.aborted)
          return deferForLease();
        onError("worker_error");
      }

      if (terminal) throw new UnrecoverableError(failure.code);
      throw new RetryCollection(failure);
    } finally {
      await lease.release().catch(() => onError("lease_release_error"));
    }
  }

  const worker = new Worker<Payload, void, "collect">(
    collectionQueueName,
    async (job, token, signal) => {
      try {
        return await process(job, token, signal);
      } catch (error) {
        if (
          error instanceof RetryCollection ||
          error instanceof UnrecoverableError ||
          error instanceof DelayedError
        )
          throw error;
        throw new RetryCollection({
          code: "worker_error",
          attempt: job.attemptsMade + 1,
        });
      }
    },
    {
      connection,
      prefix: queue.opts.prefix,
      concurrency: config.concurrency,
      lockDuration: config.lockMs,
      stalledInterval: config.stalledIntervalMs,
      maxStalledCount: 1,
      autorun: false,
      settings: {
        backoffStrategy(attemptsMade, _type, error) {
          const attempt =
            error instanceof RetryCollection
              ? (error.failure.attempt ?? attemptsMade)
              : attemptsMade;
          const exponential = Math.min(
            config.maxBackoffMs,
            config.backoffMs * 2 ** (attempt - 1),
          );
          const retryAt =
            error instanceof RetryCollection && error.failure.retryAt
              ? Date.parse(error.failure.retryAt)
              : 0;
          return Math.max(exponential, retryAt - Date.now());
        },
      },
    },
  );

  async function reconcileTerminal(job: Job<Payload, void, "collect">) {
    const id = IdSchema.safeParse(job.data?.collectionRunId);
    if (!id.success || job.id !== collectionJobId(id.data)) return;
    const outcome = await job.getState();
    if (outcome !== "failed" && outcome !== "completed") return;
    const run = await client.collectionRun.findUnique({
      where: { id: id.data },
      select: { candidateProfileId: true, status: true, metadata: true },
    });
    if (!run || isTerminal(run.status)) return;
    const state = readCollectionState(run.metadata, run.status).state;
    if (state.queuePrefix !== queuePrefix) return;
    const prior = state.lastFailure;
    const failure: Failure =
      outcome === "completed" ||
      job.failedReason === "job stalled more than allowable limit"
        ? { code: "stalled" }
        : (failureSchema.safeParse({
            code: job.failedReason,
            attempt: prior?.attempt,
          }).data ?? { code: "worker_error" });
    // A finished job cannot advance an unfinished run. Never infer success
    // without the worker's score checkpoint, or interrupt a live lease holder.
    const lease = await acquireLease(run.candidateProfileId);
    if (!lease) return;
    try {
      if ((await job.getState()) !== outcome) return;
      await createCollectionState(
        client,
        {
          candidateProfileId: run.candidateProfileId,
          collectionRunId: id.data,
        },
        lease.assertActive,
      ).fail(failure);
    } finally {
      await lease.release().catch(() => onError("lease_release_error"));
    }
  }

  const reconciliation = new Set<Promise<void>>();
  function track(operation: Promise<void>) {
    const task = operation.catch(() => onError("reconciliation_error"));
    reconciliation.add(task);
    void task.finally(() => reconciliation.delete(task));
  }
  let sweeping = false;
  let lastRunId: string | undefined;
  async function reconcileInterruptedRuns() {
    if (sweeping) return;
    sweeping = true;
    try {
      // Only inspect worker-owned runs. PostgreSQL progress can lag a terminal Redis move.
      const runs = await client.collectionRun.findMany({
        where: {
          ...(lastRunId && { id: { gt: lastRunId } }),
          status: { notIn: ["done", "failed"] },
          updatedAt: { lte: new Date(Date.now() - config.lockMs) },
          metadata: { path: ["pipeline", "queuePrefix"], equals: queuePrefix },
        },
        select: { id: true, metadata: true, status: true },
        orderBy: { id: "asc" },
        take: 50,
      });
      // Advance even past a broken job. It becomes eligible again after wraparound.
      lastRunId = runs.length === 50 ? runs[49].id : undefined;
      for (const { id, metadata, status } of runs) {
        try {
          const job = await queue.getJob(collectionJobId(id));
          if (job) await reconcileTerminal(job);
          else {
            const retryAt = readCollectionState(metadata, status).state
              .lastFailure?.retryAt;
            await publishCollectionRun(queue, id, retryAt);
          }
        } catch {
          onError("reconciliation_error");
        }
      }
    } finally {
      sweeping = false;
    }
  }

  worker.on("error", () => onError("worker_error"));
  worker.on("failed", (job) => {
    if (job) track(reconcileTerminal(job));
  });
  void worker.run().catch(() => onError("worker_error"));
  const timer = setInterval(
    () => track(reconcileInterruptedRuns()),
    config.stalledIntervalMs,
  );
  timer.unref();

  return {
    worker,
    reconcileInterruptedRuns,
    async close() {
      clearInterval(timer);
      await worker.close();
      await Promise.all(reconciliation);
    },
  };
}
