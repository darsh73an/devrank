import type { ConsentPurpose } from "@devrank/contracts";
import { Prisma, type CandidateScore } from "../generated/prisma/client";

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

// Project only score fields. Scope, identity, role and timestamps always come
// from the immutable row. Pre-R3 rows retain their original R2 gate.
export const supportedScores = Prisma.sql`(
  SELECT snapshot.id, snapshot."candidateProfileId", snapshot."collectionRunId",
    snapshot.role, snapshot."scoredAt", snapshot."createdAt",
    CASE WHEN modern THEN supported."overallScore" ELSE snapshot."overallScore" END AS "overallScore",
    CASE WHEN modern THEN supported."confidenceLevel" ELSE snapshot."confidenceLevel" END AS "confidenceLevel",
    CASE WHEN modern THEN supported."dataTrustScore" ELSE snapshot."dataTrustScore" END AS "dataTrustScore",
    CASE WHEN modern THEN supported."isInsufficientData" ELSE snapshot."isInsufficientData" END AS "isInsufficientData",
    CASE WHEN modern THEN supported."componentBreakdown" ELSE snapshot."componentBreakdown" END AS "componentBreakdown",
    CASE WHEN modern THEN supported."evidenceSummary" ELSE snapshot."evidenceSummary" END AS "evidenceSummary"
  FROM "CandidateScore" snapshot
  CROSS JOIN LATERAL (SELECT snapshot."evidenceSummary" ? 'supportedAssessment' AS modern) policy
  LEFT JOIN LATERAL jsonb_populate_record(NULL::"CandidateScore",
    snapshot."evidenceSummary"->'supportedAssessment') supported ON true
)`;

const bindings = Prisma.sql`CASE
  WHEN jsonb_typeof(score."evidenceSummary" #> '{ownershipAttribution,bindings}') = 'array'
  THEN score."evidenceSummary" #> '{ownershipAttribution,bindings}'
  ELSE '[]'::jsonb END`;

const attributed = Prisma.sql`(
  score."evidenceSummary" #>> '{ownershipAttribution,status}' IS NOT DISTINCT FROM 'attributed'
  AND jsonb_array_length(${bindings}) > 0
  AND NOT jsonb_path_exists(score."evidenceSummary", '$.provenance.coding[*] ? (@.source == "self_reported")')
  AND NOT jsonb_path_exists(score."evidenceSummary", '$.feedbackEvidence.coding[*] ? (@.source == "self_reported")')
)`;

// Completion is the publication barrier. A later retry of an older snapshot
// cannot supersede a more recently scored result. Evaluate live gates AFTER
// selection so revocation cannot resurrect another historical assessment.
export const finalized = Prisma.sql`run.status = 'done' AND
  COALESCE(run.metadata #>> '{pipeline,scoreId}', score.id) = score.id`;
export const publicationOrder = Prisma.sql`
  (NOT score."isInsufficientData" AND ${attributed}) DESC NULLS LAST,
  score."scoredAt" DESC, score.id DESC LIMIT 1`;

export async function readSupportedScores(
  tx: Prisma.TransactionClient,
  ids: readonly string[],
) {
  if (!ids.length) return [];
  return tx.$queryRaw<CandidateScore[]>`
    SELECT score.* FROM ${supportedScores} score
    JOIN "CollectionRun" run ON run.id = score."collectionRunId"
      AND run."candidateProfileId" = score."candidateProfileId"
    WHERE score.id IN (${Prisma.join(ids)}) AND ${finalized}
  `;
}

export const assessmentWithheldReason = Prisma.sql`CASE
  WHEN score.id IS NULL THEN NULL
  WHEN NOT (${finalized}) THEN 'Wait for a completed evaluation before sharing this assessment.'
  WHEN NOT (${currentGrant("data_collection")})
    THEN 'Restore data collection consent to make this assessment eligible for sharing.'
  WHEN (${attributed}) IS NOT TRUE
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
          (account.platform IN ('github','codeforces','atcoder','codewars','leetcode') AND account."proofSource" = 'challenge' AND account."proofExpiresAt" > CURRENT_TIMESTAMP)
          OR (account.platform IN ('github','gitlab') AND account."proofSource" = 'clerk'
            AND nullif(btrim(account."providerId"), '') IS NOT NULL
            AND (account.platform <> 'gitlab' OR account."providerId" ~ '^[1-9][0-9]*$'))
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
    FROM ${supportedScores} score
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

// Shared by discovery, filters, exports and comparison.
export const latestRoleScore = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT score.*, ${assessmentWithheldReason} AS reason
    FROM ${supportedScores} score
    JOIN "CollectionRun" run ON run.id = score."collectionRunId" AND run."candidateProfileId" = profile.id
    WHERE score."candidateProfileId" = profile.id AND score.role = profile."targetRole" AND ${finalized}
    ORDER BY ${publicationOrder}
  ) assessment ON true
  LEFT JOIN LATERAL (SELECT assessment.*) score ON assessment.reason IS NULL
`;
