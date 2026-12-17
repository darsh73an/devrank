import {
  assessmentWithheldReason,
  supportedScores,
} from "./assessmentEligibility";
import { RecruiterCalibrationSchema } from "@devrank/contracts";
import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";
import { componentKeys, currentGrant } from "./recruiterDiscovery";

const minimumSampleSize = 5;
const minimumPerOutcome = 2;

export async function getRecruiterCalibration(recruiterProfileId: string) {
  // Pearson correlation with a binary outcome is the point-biserial correlation.
  const rows = await prisma.$queryRaw<
    {
      role: string;
      scoringVersion: number;
      scoringRuleVersion: number;
      scoringRuleHash: string;
      metrics: { key: string; sampleSize: number; correlation: number }[];
    }[]
  >`
    WITH interviewed AS (
      SELECT entry.id, profile.id AS candidate, score.role, score."overallScore",
        score."componentBreakdown" AS components,
        score."evidenceSummary" AS evidence,
        score."evidenceSummary"->>'scoringVersion' AS formula,
        score."evidenceSummary"->>'scoringRuleVersion' AS version,
        score."evidenceSummary"->>'scoringRuleHash' AS policy,
        entry."hiredOutcome"::int::double precision AS outcome,
        terminal."createdAt" AS "decidedAt"
      FROM "PipelineEntry" entry
      JOIN "JobPosting" job ON job.id = entry."jobPostingId"
      JOIN "CandidateProfile" profile ON profile.id = entry."candidateProfileId"
      JOIN "User" owner ON owner.id = profile."userId"
      JOIN ${supportedScores} score ON score.id = entry."candidateScoreId"
        AND score."candidateProfileId" = profile.id AND score.role = job."targetRole"
      JOIN "CollectionRun" run ON run.id = score."collectionRunId"
        AND run."candidateProfileId" = profile.id
      JOIN LATERAL (
        SELECT audit."createdAt" FROM "AuditLog" audit
        WHERE audit."entityType" = 'PipelineEntry' AND audit."entityId" = entry.id
          AND audit.action = 'recruiter.pipeline_stage_changed'
          AND audit.metadata->>'to' = entry.stage::text
        ORDER BY audit."createdAt" DESC LIMIT 1
      ) terminal ON true
      WHERE job."recruiterProfileId" = ${recruiterProfileId}
        AND owner.role = 'candidate' AND ${currentGrant("recruiter_discovery")}
        AND ((entry.stage = 'hired' AND entry."hiredOutcome" IS TRUE)
          OR (entry.stage = 'rejected' AND entry."hiredOutcome" IS FALSE))
        AND (${assessmentWithheldReason}) IS NULL
        AND NOT score."isInsufficientData" AND score."scoredAt" <= entry."createdAt"
        AND EXISTS (
          SELECT 1 FROM "AuditLog" audit
          WHERE audit."entityType" = 'PipelineEntry' AND audit."entityId" = entry.id
            AND audit.action = 'recruiter.pipeline_stage_changed'
            AND audit.metadata->>'to' = 'interview'
            AND audit."createdAt" <= terminal."createdAt"
        )
    ), cohort_samples AS (
      SELECT DISTINCT ON (role, formula, version, policy, candidate) *
      FROM interviewed
      WHERE formula ~ '^[1-9][0-9]{0,8}$' AND version ~ '^[1-9][0-9]{0,8}$'
        AND policy ~ '^[a-f0-9]{64}$'
      ORDER BY role, formula, version, policy, candidate, "decidedAt" DESC, id DESC
    ), observations AS (
      SELECT role, formula, version, policy, candidate, outcome, 'overallScore' AS key, "overallScore" AS value
      FROM cohort_samples WHERE "overallScore" BETWEEN 0 AND 100
      UNION ALL
      SELECT role, formula, version, policy, candidate, outcome, component->>'key',
        (component->>'rawScore')::double precision
      FROM cohort_samples
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(components) = 'array' THEN components ELSE '[]'::jsonb END
      ) component
      WHERE component->>'key' IN (${Prisma.join([...componentKeys])})
        AND component->'isAvailable' = 'true'::jsonb
        AND jsonb_typeof(component->'rawScore') = 'number'
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(evidence #> '{feedbackEvidence,components}') = 'array'
              THEN evidence #> '{feedbackEvidence,components}' ELSE '[]'::jsonb END
          ) coverage
          WHERE coverage->>'key' = component->>'key'
            AND coverage->>'status' = 'observed'
            AND coverage->'isLowerBound' = 'false'::jsonb
        )
    ), unique_observations AS (
      SELECT role, formula, version, policy, candidate, outcome, key, min(value) AS value
      FROM observations WHERE value BETWEEN 0 AND 100
      GROUP BY role, formula, version, policy, candidate, outcome, key
      HAVING count(*) = 1
    ), metrics AS (
      SELECT role, formula, version, policy, key, count(*)::int AS "sampleSize",
        corr(value, outcome) AS correlation
      FROM unique_observations
      GROUP BY role, formula, version, policy, key
      HAVING count(*) >= ${minimumSampleSize}
        AND count(*) FILTER (WHERE outcome = 1) >= ${minimumPerOutcome}
        AND count(*) FILTER (WHERE outcome = 0) >= ${minimumPerOutcome}
        AND min(value) < max(value)
    )
    SELECT role, formula::int AS "scoringVersion", version::int AS "scoringRuleVersion",
      policy AS "scoringRuleHash",
      jsonb_agg(jsonb_build_object('key', key, 'sampleSize', "sampleSize",
        'correlation', greatest(-1, least(1, correlation))) ORDER BY key) AS metrics
    FROM metrics
    GROUP BY role, formula, version, policy
    ORDER BY role, formula::int, version::int, policy
  `;
  return RecruiterCalibrationSchema.parse({
    minimumSampleSize,
    status: rows.length ? "available" : "insufficient_sample",
    cohorts: rows,
  });
}
