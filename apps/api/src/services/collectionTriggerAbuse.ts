import type { CollectionConfig } from "../collection";
import type { Prisma } from "../generated/prisma/client";

export const collectionPenaltyAction = "collection.trigger_penalty_applied";

export type CollectionRejectionReason = "in_progress" | "cooldown";

/** Evaluate under the candidate profile lock alongside admission. */
export async function collectionTriggerPenalty(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  actorUserId: string,
  config: CollectionConfig,
  rejectionReason?: CollectionRejectionReason,
) {
  const where = { candidateProfileId };
  const state = await tx.collectionTriggerAbuse.findUnique({ where });
  const now = new Date(Date.now());
  if (state?.penaltyUntil && state.penaltyUntil > now)
    return state.penaltyUntil;
  if (!rejectionReason) return null;

  const currentWindow =
    state &&
    !state.penaltyUntil &&
    now.getTime() < state.windowStartedAt.getTime() + config.abuseWindowMs;
  const windowStartedAt = currentWindow ? state.windowStartedAt : now;
  const rejectedCount = currentWindow ? state.rejectedCount + 1 : 1;
  const penaltyUntil =
    rejectedCount >= config.abuseMaxRejections
      ? new Date(now.getTime() + config.abusePenaltyMs)
      : null;
  const data = { windowStartedAt, rejectedCount, penaltyUntil };
  await tx.collectionTriggerAbuse.upsert({
    where,
    create: { ...where, ...data },
    update: data,
  });
  if (penaltyUntil) {
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: collectionPenaltyAction,
        entityType: "CandidateProfile",
        entityId: candidateProfileId,
        createdAt: now,
        metadata: {
          reason: rejectionReason,
          rejectedCount,
          penaltyUntil: penaltyUntil.toISOString(),
        },
      },
    });
  }
  return penaltyUntil;
}
