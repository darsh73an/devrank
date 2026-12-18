import {
  CONSENT_POLICY_VERSION,
  ConsentPurposeSchema,
  type CandidateConsentState,
  type ConsentPurpose,
  type UpdateCandidateConsent,
} from "@devrank/contracts";
import type { CandidateConsent, Prisma } from "../generated/prisma/client";
import { withCandidateProfile } from "./candidateProfiles";

// The schema allows multiple records per purpose. The most recently updated one is effective.
const latestConsentFirst = [
  { updatedAt: "desc" },
  { createdAt: "desc" },
  { id: "desc" },
] satisfies Prisma.CandidateConsentOrderByWithRelationInput[];

export const currentConsentsQuery = {
  distinct: ["purpose"],
  orderBy: latestConsentFirst,
} satisfies Prisma.CandidateConsentFindManyArgs;

function serializeConsent(record: CandidateConsent) {
  return {
    ...record,
    grantedAt: record.grantedAt?.toISOString() ?? null,
    withdrawnAt: record.withdrawnAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function serializeConsentState(
  candidateProfileId: string,
  currentRecords: CandidateConsent[],
): CandidateConsentState {
  const byPurpose = new Map(
    currentRecords.map((record) => [record.purpose, record]),
  );
  const records = ConsentPurposeSchema.options.flatMap((purpose) => {
    const record = byPurpose.get(purpose);
    return record ? [serializeConsent(record)] : [];
  });
  return {
    candidateProfileId,
    policyVersion: CONSENT_POLICY_VERSION,
    permissions: {
      data_collection: byPurpose.get("data_collection")?.granted ?? false,
      recruiter_discovery:
        byPurpose.get("recruiter_discovery")?.granted ?? false,
      recruiter_outreach: byPurpose.get("recruiter_outreach")?.granted ?? false,
      contact_sharing: byPurpose.get("contact_sharing")?.granted ?? false,
      scorecard_sharing: byPurpose.get("scorecard_sharing")?.granted ?? false,
      resume_sharing: byPurpose.get("resume_sharing")?.granted ?? false,
    },
    records,
  };
}

export async function updateCandidateConsents(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  actorUserId: string,
  updates: UpdateCandidateConsent["consents"],
) {
  const now = new Date();
  for (const update of updates) {
    const { purpose, granted } = update;
    if (granted && update.policyVersion !== CONSENT_POLICY_VERSION)
      throw Object.assign(
        new Error(
          "Consent policy changed. Reload this page, review the current terms and grant again.",
        ),
        { status: 409 },
      );
    if (!granted && purpose === "data_collection") {
      const stopped = await tx.collectionRun.updateMany({
        where: { candidateProfileId, status: { notIn: ["done", "failed"] } },
        data: {
          status: "failed",
          completedAt: now,
          errorMessage: "consent_required",
        },
      });
      if (stopped.count)
        await tx.candidateProfile.update({
          where: { id: candidateProfileId },
          data: { collectionStatus: "failed" },
        });
    }
    const where = { candidateProfileId, purpose };
    if (purpose === "scorecard_sharing" && !granted)
      await tx.scorecardShare.deleteMany({ where: { candidateProfileId } });
    const previous = await tx.candidateConsent.findFirst({
      where,
      orderBy: latestConsentFirst,
    });
    const policyVersion = CONSENT_POLICY_VERSION;
    if (
      previous?.granted === granted &&
      previous.policyVersion === policyVersion
    )
      continue;

    const data = {
      granted,
      policyVersion,
      grantedAt: granted ? now : (previous?.grantedAt ?? null),
      withdrawnAt: granted
        ? null
        : previous?.granted
          ? now
          : (previous?.withdrawnAt ?? null),
    };
    const record = previous
      ? await tx.candidateConsent.update({ where: { id: previous.id }, data })
      : await tx.candidateConsent.create({ data: { ...where, ...data } });
    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "candidate.consent_updated",
        entityType: "CandidateConsent",
        entityId: record.id,
        metadata: {
          candidateProfileId,
          purpose,
          granted,
          previousGranted: previous?.granted ?? null,
          policyVersion,
          previousPolicyVersion: previous?.policyVersion ?? null,
          grantedAt: data.grantedAt?.toISOString() ?? null,
          withdrawnAt: data.withdrawnAt?.toISOString() ?? null,
        },
      },
    });
  }
}

/** Check collection consent under the same profile lock used for consent changes. */
export function withCandidateDataCollectionConsent<T>(
  userId: string,
  operation: (
    tx: Prisma.TransactionClient,
    candidateProfileId: string,
  ) => Promise<T>,
) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    await requireCandidateDataCollectionConsent(tx, candidateProfileId);
    return operation(tx, candidateProfileId);
  });
}

/** Call under the candidate profile lock for any state-changing operation. */
export async function requireCandidateDataCollectionConsent(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
) {
  if (
    !(await candidateConsentGranted(tx, candidateProfileId, "data_collection"))
  ) {
    throw Object.assign(new Error("Data collection consent is required"), {
      status: 403,
      code: "CONSENT_REQUIRED",
    });
  }
}

export async function candidateConsentGranted(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
  purpose: ConsentPurpose,
) {
  const consent = await tx.candidateConsent.findFirst({
    where: { candidateProfileId, purpose },
    orderBy: latestConsentFirst,
    select: { granted: true },
  });
  return consent?.granted === true;
}
