import { Prisma } from "../generated/prisma/client";
import type {
  EvidenceStaleWarning,
  EvidenceTrust,
  Platform,
} from "@devrank/contracts";

const dayMs = 86_400_000;

// Profile activity and cumulative practice totals are useful on a monthly
// cadence. Contest ratings can move several times in that same interval.
export const platformFreshnessDays: Partial<Record<Platform, number>> = {
  github: 30,
  gitlab: 30,
  hackerrank: 30,
  codeforces: 14,
  leetcode: 30,
};

// Pinned code remains inspectable over longer periods. Endpoint reachability
// can change with a single release or hosting change.
export const repositoryFreshnessDays = 90;
export const deploymentFreshnessDays = 7;

export function presentFreshness(
  observedAt: Date | null | undefined,
  policy: EvidenceStaleWarning | undefined,
  now: number,
): Pick<EvidenceTrust, "freshness" | "staleWarning"> {
  const observed = observedAt?.getTime();
  if (
    !policy ||
    observed === undefined ||
    !Number.isFinite(observed) ||
    !Number.isFinite(now) ||
    observed > now
  ) {
    return { freshness: null };
  }
  return now - observed > policy.thresholdDays * dayMs
    ? { freshness: "stale", staleWarning: policy }
    : { freshness: "fresh" };
}

export function observationTimestamp(date: Date | null | undefined) {
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

// Discovery must filter before LIMIT and COUNT. Only inspect rows cited by
// this candidate's selected assessment, never a more recent unrelated run.
export function discoveryFreshness(now: number) {
  const thresholds = Prisma.join(
    Object.entries(platformFreshnessDays).map(
      ([platform, days]) => Prisma.sql`(${platform}::text, ${days}::integer)`,
    ),
  );
  return Prisma.sql`(
    SELECT CASE
      WHEN bool_or(age > days * 86400000::bigint) THEN 'stale'
      WHEN count(*) = 0 OR bool_or(age IS NULL OR age < 0 OR days IS NULL) THEN 'unknown'
      ELSE 'fresh' END
    FROM (
      SELECT ${now} - extract(epoch FROM observation.at) * 1000 AS age, observation.days
      FROM (
        SELECT platform."fetchedAt" AS at, policy.days
        FROM jsonb_array_elements(
          jsonb_path_query_array(score."evidenceSummary", '$.provenance.gitlabSnapshotId ? (@.type() == "string")') ||
          jsonb_path_query_array(score."evidenceSummary", '$.provenance.githubSnapshotId ? (@.type() == "string")') ||
          jsonb_path_query_array(score."evidenceSummary", '$.provenance.coding[*].snapshotId ? (@.type() == "string")')
        ) ref
        LEFT JOIN "PlatformSnapshot" platform ON platform.id = ref #>> '{}'
          AND platform."candidateProfileId" = profile.id AND platform."collectionRunId" = score."collectionRunId"
          AND platform."collectionMethod" = 'auto_fetched'
          AND EXISTS (SELECT FROM jsonb_each(platform."normalizedMetrics") metric
            WHERE metric.key IN ('problemsSolved','easySolved','mediumSolved','hardSolved','contestRating',
              'contestsParticipated','publicRepositoryCount','eligibleRepositoryCount','commitCount')
            AND jsonb_typeof(metric.value) = 'number')
        LEFT JOIN (VALUES ${thresholds}) policy(platform, days) ON policy.platform = platform.platform::text
        UNION ALL
        SELECT repo."createdAt", ${repositoryFreshnessDays}::integer
        FROM jsonb_path_query(score."evidenceSummary", '$.provenance.repositoryEvidenceIds[*]') ref
        LEFT JOIN "RepositoryEvidence" repo ON repo.id = ref #>> '{}'
          AND repo."candidateProfileId" = profile.id AND repo."collectionRunId" = score."collectionRunId"
          AND NOT repo."isFork" AND NOT repo."isDuplicate"
          AND repo."detectedSignals"->>'scanStatus' IN ('complete','partial','empty')
        UNION ALL
        SELECT probe."verifiedAt", ${deploymentFreshnessDays}::integer
        FROM jsonb_path_query(score."evidenceSummary", '$.provenance.deploymentVerificationIds[*]') ref
        LEFT JOIN "DeploymentVerification" probe ON probe.id = ref #>> '{}'
          AND probe."candidateProfileId" = profile.id AND probe."collectionRunId" = score."collectionRunId"
          AND ((probe."isReachable" AND probe."httpStatus" BETWEEN 200 AND 299) OR probe."httpStatus" BETWEEN 400 AND 599)
      ) observation
    ) ages
  )`;
}
