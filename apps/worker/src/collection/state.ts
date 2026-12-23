import {
  CandidateScoreSchema,
  collectionEvidenceIssueMessage,
  CollectionEventLogSchema,
  PlatformSchema,
  type CollectionEventLog,
  type CollectionStatus,
  type CodeAnalysisReport,
  type Platform,
} from "@devrank/contracts";
import { z } from "zod";
import {
  collectionCooldownUntil,
  collectionProgress as progress,
  pendingCollectionEvent,
} from "@devrank/api/collection";
import { stageNotification } from "@devrank/api/notifications";
import type { Prisma, PrismaClient } from "../prisma";
import {
  CollectionStopped,
  failureSchema,
  upstreamIssueSchema,
  type Failure,
} from "./failures";

const checkpointSchema = z.object({
  retry: z.boolean(),
  issue: upstreamIssueSchema.optional(),
});

const stateSchema = z.object({
  queuePrefix: z.string().optional(),
  progressPercentage: z.number(),
  logs: z.array(CollectionEventLogSchema),
  checkpoints: z.record(z.string(), checkpointSchema),
  manualFallbackPlatforms: z.array(PlatformSchema),
  failedAttempts: z.number().int().nonnegative().optional(),
  lastFailure: failureSchema.optional(),
  scoreId: z.string().optional(),
});

type Checkpoint = z.infer<typeof checkpointSchema>;
type State = z.infer<typeof stateSchema>;

export function isTerminal(status: CollectionStatus) {
  return status === "done" || status === "failed";
}

export function readCollectionState(
  metadata: unknown,
  status: CollectionStatus,
) {
  const record =
    z.record(z.string(), z.unknown()).safeParse(metadata).data ?? {};
  const state: State = stateSchema.parse(
    record.pipeline ?? {
      progressPercentage: progress[status],
      logs: [],
      checkpoints: {},
      manualFallbackPlatforms: [],
    },
  );
  return { record, state };
}

export type RunScope = { collectionRunId: string; candidateProfileId: string };

export function createCollectionState(
  client: PrismaClient,
  scope: RunScope,
  assertActive?: () => Promise<void>,
) {
  const { candidateProfileId, collectionRunId } = scope;
  const where = { id: collectionRunId, candidateProfileId };

  async function checkConsent(db: Prisma.TransactionClient = client) {
    await assertActive?.();
    const consent = await db.candidateConsent.findFirst({
      where: {
        candidateProfileId,
        purpose: "data_collection",
        candidateProfile: {
          user: { role: "candidate" },
          targetRole: { not: null },
          collectionRuns: {
            some: {
              id: collectionRunId,
              status: { notIn: ["done", "failed"] },
            },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { granted: true, id: true, updatedAt: true },
    });
    if (!consent?.granted)
      throw new CollectionStopped({ code: "consent_required" });
    return consent;
  }

  async function mutate(
    apply: (context: {
      tx: Prisma.TransactionClient;
      run: NonNullable<
        Awaited<ReturnType<typeof client.collectionRun.findFirst>>
      >;
      state: State;
      record: Record<string, unknown>;
      append: (
        step: string,
        status: CollectionStatus,
        message: string,
        platform?: Platform,
      ) => void;
    }) => Promise<Prisma.CollectionRunUpdateInput | undefined>,
  ) {
    return client.$transaction(async (tx) => {
      const [profile] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "CandidateProfile" WHERE "id" = ${candidateProfileId} FOR UPDATE
      `;
      if (!profile) return;
      await assertActive?.();
      const run = await tx.collectionRun.findFirst({ where });
      if (!run || isTerminal(run.status)) return;
      const { state, record } = readCollectionState(run.metadata, run.status);
      function append(
        step: string,
        status: CollectionStatus,
        message: string,
        platform?: Platform,
      ) {
        const event: CollectionEventLog = {
          step,
          status,
          message,
          platform: platform ?? null,
          timestamp: new Date().toISOString(),
        };
        state.logs.push(event);
      }
      if (!state.logs.length)
        state.logs.push(pendingCollectionEvent(run.createdAt));
      const data = await apply({ tx, run, state, record, append });
      if (!data) return run;
      const updated = await tx.collectionRun.update({
        where,
        data: {
          ...data,
          // Prisma exposes JSON as unknown through the existing run DTO.
          metadata: { ...record, pipeline: state } as Prisma.InputJsonValue,
        },
      });
      const operationalFailure =
        updated.status === "failed" &&
        (updated.errorMessage === "worker_error" ||
          updated.errorMessage === "stalled");
      if (
        updated.status === "done" ||
        (updated.status === "failed" &&
          (updated.startedAt || operationalFailure))
      ) {
        await stageNotification(
          tx,
          updated.status === "done"
            ? "evaluationCompleted"
            : "evaluationFailed",
          collectionRunId,
          { candidateProfileId },
        );
      }
      if (operationalFailure)
        await stageNotification(tx, "evaluationNeedsReview", collectionRunId, {
          admins: true,
        });
      return updated;
    });
  }

  return {
    consentRevision: checkConsent,
    async checkConsent() {
      await checkConsent();
    },
    async initializePending(queuePrefix: string) {
      return mutate(async ({ run, state }) => {
        if (state.queuePrefix === queuePrefix) return;
        if (state.queuePrefix || run.status !== "pending")
          throw new Error("Collection run belongs to another queue");
        state.queuePrefix = queuePrefix;
        return {};
      });
    },
    async begin(cooldownMs: number) {
      return mutate(async ({ tx, run, state, append }) => {
        await checkConsent(tx);
        if (run.startedAt) return;
        const profile = await tx.candidateProfile.findUniqueOrThrow({
          where: { id: candidateProfileId },
          select: { targetRole: true },
        });
        if (!profile.targetRole)
          throw new CollectionStopped({ code: "target_role_required" });
        const anotherActive = await tx.collectionRun.findFirst({
          where: {
            candidateProfileId,
            id: { not: collectionRunId },
            startedAt: { not: null },
            status: { notIn: ["done", "failed"] },
          },
          select: { id: true },
        });
        if (anotherActive)
          throw new CollectionStopped({ code: "collection_in_progress" });
        const retryAt = await collectionCooldownUntil(
          tx,
          candidateProfileId,
          cooldownMs,
          { excludeRunId: collectionRunId },
        );
        if (retryAt)
          throw new CollectionStopped({
            code: "cooldown",
            retryAt: retryAt.toISOString(),
          });
        state.progressPercentage = progress.collecting;
        append("collecting", "collecting", "Collecting platform evidence.");
        await tx.candidateProfile.update({
          where: { id: candidateProfileId },
          data: { collectionStatus: "collecting" },
        });
        return { status: "collecting", startedAt: new Date() };
      });
    },
    async advance(
      from: CollectionStatus,
      to: "scanning" | "scoring" | "generating_feedback" | "done",
      scoreId?: string,
      codeAnalysis?: {
        reports: CodeAnalysisReport[];
        isCurrent: (tx: Prisma.TransactionClient) => Promise<boolean>;
      },
      advisoryUnavailable = false,
    ) {
      return mutate(async ({ tx, run, state, record, append }) => {
        if (run.status === to) return;
        if (run.status !== from)
          throw new Error("Unexpected collection transition");
        await checkConsent(tx);
        if (to === "done") {
          const checkpoint =
            state.scoreId &&
            (await tx.candidateScore.findFirst({
              where: { id: state.scoreId, candidateProfileId, collectionRunId },
            }));
          if (!checkpoint) throw new Error("Missing score checkpoint");
          const validated = CandidateScoreSchema.parse({
            ...checkpoint,
            scoredAt: checkpoint.scoredAt.toISOString(),
            createdAt: checkpoint.createdAt.toISOString(),
          });
          if (
            !validated.componentBreakdown.length ||
            !validated.evidenceSummary.readiness
          )
            throw new Error("Invalid score checkpoint");
          if (advisoryUnavailable) record.advisoryUnavailable = true;
        }
        if (to === "done" && codeAnalysis && (await codeAnalysis.isCurrent(tx)))
          record.codeAnalysisReports = codeAnalysis.reports;
        if (scoreId) state.scoreId = scoreId;
        delete state.lastFailure;
        state.progressPercentage = progress[to];
        const messages = {
          scanning: "Scanning repositories and verifying deployments.",
          scoring: "Scoring collected evidence.",
          generating_feedback: "Generating candidate feedback.",
          done: advisoryUnavailable
            ? "Scoring complete. Some advisory feedback is unavailable."
            : "Collection completed.",
        };
        append(to, to, messages[to]);
        await tx.candidateProfile.update({
          where: { id: candidateProfileId },
          data: { collectionStatus: to },
        });
        return {
          status: to,
          ...(to === "done" ? { completedAt: new Date() } : {}),
        };
      });
    },
    async checkpoint(
      key: string,
      result: Checkpoint,
      options: {
        platform?: Platform;
        manualFallback?: boolean;
        persist?: (tx: Prisma.TransactionClient) => Promise<void>;
      } = {},
    ) {
      return mutate(async ({ tx, state, run, append }) => {
        await checkConsent(tx);
        await options.persist?.(tx);
        state.checkpoints[key] = result;
        const { platform } = options;
        if (platform && options.manualFallback !== undefined) {
          state.manualFallbackPlatforms = state.manualFallbackPlatforms.filter(
            (entry) => entry !== platform,
          );
          if (options.manualFallback)
            state.manualFallbackPlatforms.push(platform);
        }
        append(
          result.issue ? "evidence_partial" : "evidence_saved",
          run.status,
          result.issue
            ? collectionEvidenceIssueMessage(result.issue.reason)
            : "Evidence recorded.",
          platform,
        );
        return {};
      });
    },
    async retry(failure: Failure) {
      return mutate(async ({ run, state, append }) => {
        state.lastFailure = failure;
        state.failedAttempts = Math.max(
          state.failedAttempts ?? 0,
          failure.attempt ?? 0,
        );
        append(
          "retry_scheduled",
          run.status,
          "Collection will retry.",
          failure.platform,
        );
        return {};
      });
    },
    async fail(failure: Failure) {
      return mutate(async ({ tx, run, state, append }) => {
        state.lastFailure = failure;
        append(
          "failed",
          "failed",
          `Collection stopped (${failure.code}).`,
          failure.platform,
        );
        if (run.startedAt) {
          await tx.candidateProfile.update({
            where: { id: candidateProfileId },
            data: { collectionStatus: "failed" },
          });
        }
        return {
          status: "failed",
          completedAt: new Date(),
          errorMessage: failure.code,
        };
      });
    },
    async read() {
      return client.collectionRun.findFirst({ where });
    },
  };
}
