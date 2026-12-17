import type { ConsentPurpose } from "@devrank/contracts";
import { Prisma } from "../generated/prisma/client";

// Queries bind the candidate and assessment through the profile and score aliases.
export function currentGrant(purpose: ConsentPurpose) {
  return Prisma.sql`(
    SELECT consent."granted" FROM "CandidateConsent" consent
    WHERE consent."candidateProfileId" = profile."id"
      AND consent."purpose" = CAST(${purpose} AS "ConsentPurpose")
    ORDER BY consent."updatedAt" DESC, consent."createdAt" DESC, consent."id" DESC
    LIMIT 1
  ) IS TRUE`;
}

const bindings = Prisma.sql`CASE
  WHEN jsonb_typeof(score."evidenceSummary" #> '{ownershipAttribution,bindings}') = 'array'
  THEN score."evidenceSummary" #> '{ownershipAttribution,bindings}'
  ELSE '[]'::jsonb END`;

export const assessmentWithheldReason = Prisma.sql`CASE
  WHEN score.id IS NULL THEN NULL
  WHEN NOT (${currentGrant("data_collection")})
    THEN 'Restore data collection consent to make this assessment eligible for sharing.'
  WHEN score."evidenceSummary" #>> '{ownershipAttribution,status}' IS DISTINCT FROM 'attributed'
    OR jsonb_array_length(${bindings}) = 0
    THEN 'Verify ownership, use attributable fetched evidence, and run a fresh evaluation. Claims that rely on self-reported or unattributed evidence are withheld.'
  WHEN EXISTS (
    SELECT 1 FROM jsonb_array_elements(${bindings}) AS binding
    WHERE NOT EXISTS (
      SELECT 1 FROM "PlatformAccount" account
      WHERE account."candidateProfileId" = profile.id
        AND account.id = binding->>'accountId'
        AND account.platform::text = binding->>'platform'
        AND lower(account.handle) = binding->>'handle'
        AND account."proofId" = binding->>'proofId'
        AND account."isVerified" AND account."verifiedAt" <= score."scoredAt"
        AND (
          (account."proofSource" = 'challenge' AND account."proofExpiresAt" > CURRENT_TIMESTAMP)
          OR (account.platform = 'github' AND account."proofSource" = 'clerk'
            AND nullif(btrim(account."providerId"), '') IS NOT NULL)
        )
    )
  ) THEN 'Renew ownership verification and run a fresh evaluation for the currently linked accounts.'
  ELSE NULL END`;

export async function assessmentEligibility(
  tx: Prisma.TransactionClient,
  scoreIds: readonly string[],
  purpose?: "scorecard_sharing" | "recruiter_discovery",
) {
  if (!scoreIds.length) return new Map<string, string | null>();
  const rows = await tx.$queryRaw<{ id: string; reason: string | null }[]>`
    SELECT score.id, ${assessmentWithheldReason} AS reason
    FROM "CandidateScore" score
    JOIN "CandidateProfile" profile ON profile.id = score."candidateProfileId"
    JOIN "User" owner ON owner.id = profile."userId" AND owner.role = 'candidate'
    JOIN "CollectionRun" run ON run.id = score."collectionRunId" AND run."candidateProfileId" = profile.id
    WHERE score.id IN (${Prisma.join(scoreIds)})
      ${purpose ? Prisma.sql`AND ${currentGrant(purpose)}` : Prisma.empty}
  `;
  return new Map(rows.map(({ id, reason }) => [id, reason]));
}

export async function requireEligibleAssessment(
  tx: Prisma.TransactionClient,
  scoreId: string,
  purpose?: "scorecard_sharing",
) {
  const eligibility = await assessmentEligibility(tx, [scoreId], purpose);
  const reason = eligibility.get(scoreId);
  if (reason !== null)
    throw Object.assign(
      new Error(
        reason ??
          "This assessment is unavailable. Check sharing permissions and run a fresh evaluation.",
      ),
      { status: 409, code: "CONFLICT" },
    );
}
