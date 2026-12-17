import { discoveryFreshness } from "./evidenceFreshness";
import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";
import {
  CandidateEvidenceSummarySchema,
  CandidateReadinessSchema,
  CandidateScoreSchema,
  ConfidenceLevelSchema,
  EmailSchema,
  PlatformSchema,
  RecruiterCandidateSchema,
  ScoringRevisionSchema,
  type AssessmentEvidenceTrust,
  type CandidateDiscoveryQuery,
  type CandidateReportEvidenceSchema,
  type DeveloperRole,
  type ExperienceLevel,
  type RecruiterMatchSummary,
} from "@devrank/contracts";
import { coverageSchema, loadAssessmentEvidence } from "./candidateReports";
import { jobNotFound } from "./recruiterJobs";

import {
  latestRoleScore,
  readSupportedScores,
  currentGrant,
} from "./assessmentEligibility";
export { currentGrant } from "./assessmentEligibility";

/** Resolve visibility from PostgreSQL, including when rechecking previously selected IDs. */
export async function findDiscoverableCandidateIds(
  candidateProfileIds?: readonly string[],
) {
  if (candidateProfileIds?.length === 0) return [];

  const ids = candidateProfileIds
    ? Prisma.sql`AND profile."id" IN (${Prisma.join(candidateProfileIds)})`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT profile."id"
    FROM "CandidateProfile" profile
    JOIN "User" owner ON owner."id" = profile."userId"
    WHERE owner."role" = 'candidate'
      AND ${currentGrant("recruiter_discovery")}
      ${ids}
    ORDER BY profile."id"
  `;
  return rows.map(({ id }) => id);
}

const technicalSignals = [
  ["API development", "signals", "api_routes"],
  ["Database design", "signals", "database_schema"],
  ["Database migrations", "signals", "database_migrations"],
  ["Unit testing", "signals", "unit_tests"],
  ["Integration testing", "signals", "integration_tests"],
  ["Docker", "signals", "dockerfile"],
  ["CI/CD", "signals", "ci_cd"],
  ["Architecture", "signals", "architecture_layout"],
  ...["React", "Next.js", "Vue", "Angular"].map((skill) => [
    skill,
    "frontendFrameworks",
    skill,
  ]),
  ...["Express", "NestJS", "FastAPI", "Django", "Spring"].map((skill) => [
    skill,
    "backendFrameworks",
    skill,
  ]),
  ...["PostgreSQL", "MySQL", "SQLite", "MongoDB", "Prisma"].map((skill) => [
    skill,
    "databases",
    skill,
  ]),
] as const;

export const componentKeys = new Set([
  "codingProfile",
  "projectDepth",
  "githubActivity",
  "frameworkRepos",
  "deployedProjects",
  "apiProjects",
  "databaseEvidence",
  "testingAndDocker",
]);
const skillRows = Prisma.join(
  technicalSignals.map(
    ([label, field, signal]) =>
      Prisma.sql`(${label}::text, ${field}::text, ${signal}::text)`,
  ),
);
export function candidateReference(jobId: string | undefined, blind: boolean) {
  return blind
    ? Prisma.sql`'br_' || encode(sha256(convert_to(${jobId ?? ""} || ':' || profile."id" || ':' || viewer."blindReviewKey"::text, 'UTF8')), 'hex')`
    : Prisma.sql`profile."id"`;
}

export const verifiedSkills = Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT array_agg(DISTINCT signal.label ORDER BY signal.label) AS skills
          FROM "RepositoryEvidence" repo JOIN (VALUES ${skillRows}) signal(label, field, value)
            ON jsonb_typeof(repo."detectedSignals" -> signal.field) = 'array'
            AND (repo."detectedSignals" -> signal.field) ? signal.value
          WHERE repo."candidateProfileId" = profile.id AND repo."collectionRunId" = score."collectionRunId"
            AND (score."evidenceSummary" #> '{provenance,repositoryEvidenceIds}') ? repo.id
            AND EXISTS (
              SELECT 1 FROM jsonb_array_elements(score."evidenceSummary" #> '{ownershipAttribution,bindings}') AS binding
              WHERE binding->>'platform' = 'github' AND binding->>'proofId' = repo."detectedSignals"->>'ownershipProofId'
            )
            AND NOT repo."isFork" AND NOT repo."isDuplicate"
            AND repo."detectedSignals" #>> '{provenance,source}' = 'github_rest'
            AND repo."detectedSignals" #>> '{provenance,commitSha}' ~ '^[a-fA-F0-9]{40}$'
            AND repo."detectedSignals" #>> '{provenance,treeSha}' ~ '^[a-fA-F0-9]{40}$'
        ) derived ON true
`;
const exportLimit = 500;

type DiscoveryRow = {
  scoreId: string | null;
  assessmentWithheldReason: string | null;
  id: string;
  name: string | null;
  email: string | null;
  targetRole: DeveloperRole | null;
  experienceLevel: ExperienceLevel | null;
  overallScore: number | null;
  dataTrustScore: number | null;
  confidenceLevel: string | null;
  readiness: string | null;
  isInsufficientData: boolean | null;
  scoredAt: string | null;
  evidenceAvailable: boolean;
  verifiedPlatforms: unknown[];
  topSkills: string[];
  canOutreach: boolean;
  canViewContact: boolean;
  components: unknown;
  coverage: unknown;
  scoringRevision: unknown;
};

const order = {
  score: Prisma.sql`("overallScore" IS NULL), "targetRole", "scoringRevision" DESC NULLS LAST,
    CASE WHEN "scoringRevision" IS NOT NULL THEN "overallScore" END DESC NULLS LAST`,
  trust: Prisma.sql`"dataTrustScore" DESC NULLS LAST`,
  recent: Prisma.sql`"scoredAt" DESC NULLS LAST`,
};

export function reviewComponents(breakdown: unknown, evidenceSummary: unknown) {
  const summary =
    CandidateEvidenceSummarySchema.safeParse(evidenceSummary).data;
  const coverage = coverageSchema.safeParse(summary?.feedbackEvidence).data;
  return projectComponents(breakdown, coverage?.components);
}

function projectComponents(
  breakdown: unknown,
  coverage: ReturnType<typeof coverageSchema.parse>["components"] | undefined,
) {
  const components =
    CandidateScoreSchema.shape.componentBreakdown.safeParse(breakdown).data ??
    [];
  return components
    .filter(({ key }) => componentKeys.has(key))
    .map(({ notes: _notes, ...component }) => {
      const observation = coverage?.find(({ key }) => key === component.key);
      return {
        ...component,
        rawScore: component.isAvailable ? component.rawScore : null,
        weightedScore: component.isAvailable ? component.weightedScore : null,
        status: component.isAvailable
          ? ("observed" as const)
          : observation?.status === "missing"
            ? ("missing" as const)
            : ("unavailable" as const),
        isLowerBound:
          component.isAvailable && Boolean(observation?.isLowerBound),
      };
    });
}

function summarizeMatch(
  components: ReturnType<typeof projectComponents>,
  evidence: Pick<
    ReturnType<typeof CandidateReportEvidenceSchema.parse>,
    "missingPlatforms" | "platformShortfall" | "repositoryShortfall"
  >,
): RecruiterMatchSummary {
  const strengths = components.flatMap(({ key, weightedScore }) =>
    weightedScore !== null && weightedScore > 0 ? [{ key, weightedScore }] : [],
  );
  strengths.sort(
    (a, b) => b.weightedScore - a.weightedScore || a.key.localeCompare(b.key),
  );
  const componentGaps = components.flatMap<
    RecruiterMatchSummary["componentGaps"][number]
  >(({ key, status, rawScore, isLowerBound }) => {
    if (status !== "observed") return [{ key, kind: status }];
    if (isLowerBound) return [{ key, kind: "partial" }];
    return rawScore === 0 ? [{ key, kind: "zero" }] : [];
  });
  componentGaps.sort((a, b) => a.key.localeCompare(b.key));
  const { missingPlatforms, platformShortfall, repositoryShortfall } = evidence;
  return {
    strengths: strengths.slice(0, 2),
    componentGaps,
    missingPlatforms: [...new Set(missingPlatforms)].sort(),
    platformShortfall,
    repositoryShortfall,
  };
}

function project(
  row: DiscoveryRow,
  blindReview: boolean,
  required: string[],
  evidenceTrust: AssessmentEvidenceTrust,
  matchSummary?: RecruiterMatchSummary,
) {
  const skills = new Set(row.topSkills.map((item) => item.toLowerCase()));
  return RecruiterCandidateSchema.parse({
    candidateProfileId: row.id,
    blindReview,
    name: row.name?.trim() || null,
    email: EmailSchema.safeParse(row.email).data ?? null,
    targetRole: row.targetRole,
    experienceLevel: row.experienceLevel,
    assessmentWithheldReason: row.assessmentWithheldReason,
    overallScore: row.overallScore,
    dataTrustScore: row.dataTrustScore,
    confidenceLevel:
      ConfidenceLevelSchema.safeParse(row.confidenceLevel).data ?? null,
    readiness: CandidateReadinessSchema.safeParse(row.readiness).data ?? null,
    isInsufficientData: row.isInsufficientData ?? true,
    scoredAt: row.scoredAt && new Date(row.scoredAt).toISOString(),
    evidenceAvailable: row.evidenceAvailable,
    evidenceTrust,
    scoringRevision:
      ScoringRevisionSchema.safeParse(row.scoringRevision).data ?? null,
    matchSummary,
    topSkills: row.topSkills,
    verifiedPlatforms: row.verifiedPlatforms.filter(
      (v) => PlatformSchema.safeParse(v).success,
    ),
    canOutreach: row.canOutreach,
    canViewContact: row.canViewContact,
    skillOverlap: {
      matched: required.filter((skill) => skills.has(skill.toLowerCase())),
      missing: required.filter((skill) => !skills.has(skill.toLowerCase())),
    },
    components: projectComponents(
      row.components,
      coverageSchema.safeParse(row.coverage).data?.components,
    ),
  });
}

export function discoverCandidates(options: {
  recruiterProfileId: string;
  userId: string;
  query: CandidateDiscoveryQuery;
  candidateId?: string;
  exportCsv?: boolean;
}) {
  const { recruiterProfileId, userId, query, candidateId, exportCsv } = options;
  return prisma.$transaction(
    async (tx) => {
      const job = query.jobId
        ? await tx.jobPosting.findUnique({
            where: { id: query.jobId, recruiterProfileId },
            select: {
              targetRole: true,
              experienceLevel: true,
              minScore: true,
              acceptedReadiness: true,
              requiredSkills: true,
              blindReview: true,
            },
          })
        : null;
      if (query.jobId && !job) throw jobNotFound();
      const blind = job?.blindReview || (query.blindReview ?? !job);
      const canViewContact = !blind && !!candidateId && !exportCsv;
      const alias = candidateReference(query.jobId, blind);
      const limit = exportCsv ? exportLimit : candidateId ? 1 : query.limit;
      const offset = exportCsv || candidateId ? 0 : (query.page - 1) * limit;
      const now = Date.now();
      const filters = [Prisma.sql`true`];
      for (const level of [query.experienceLevel, job?.experienceLevel])
        if (level) filters.push(Prisma.sql`"experienceLevel"::text = ${level}`);
      const minScore = Math.max(query.minScore ?? -1, job?.minScore ?? -1);
      if (minScore >= 0)
        filters.push(Prisma.sql`"overallScore" >= ${minScore}`);
      if (query.minDataTrust !== undefined)
        filters.push(Prisma.sql`"dataTrustScore" >= ${query.minDataTrust}`);
      if (query.readiness)
        filters.push(Prisma.sql`readiness = ${query.readiness}`);
      if (job?.acceptedReadiness.length)
        filters.push(
          Prisma.sql`readiness IN (${Prisma.join(job.acceptedReadiness)})`,
        );
      if (query.verifiedPlatform)
        filters.push(
          Prisma.sql`"verifiedPlatforms" ? ${query.verifiedPlatform}`,
        );
      if (query.evidenceAvailable !== undefined)
        filters.push(
          Prisma.sql`"evidenceAvailable" = ${query.evidenceAvailable}`,
        );
      for (const skill of query.skills ?? [])
        filters.push(
          Prisma.sql`${skill.toLowerCase()} = ANY (ARRAY(SELECT lower(s) FROM unnest("topSkills") AS s))`,
        );
      if (query.search)
        filters.push(
          Prisma.sql`strpos(lower(concat_ws(' ', name, replace("targetRole"::text, '_', ' '), array_to_string("topSkills", ' '))), lower(${query.search})) > 0`,
        );

      const [{ total, items }] = await tx.$queryRaw<
        { total: number; items: DiscoveryRow[] }[]
      >`
      WITH assessed AS (
        SELECT ${alias} AS id, score.id AS "scoreId", assessment.reason AS "assessmentWithheldReason",
          ${blind ? Prisma.sql`NULL::text` : Prisma.sql`owner.name`} AS name,
          ${canViewContact ? Prisma.sql`CASE WHEN ${currentGrant("contact_sharing")} THEN owner.email END` : Prisma.sql`NULL::text`} AS email,
          profile."targetRole", profile."experienceLevel",
          CASE WHEN score."evidenceSummary"->>'scoringRuleHash' ~ '^[a-f0-9]{64}$'
            AND jsonb_typeof(score."evidenceSummary"->'scoringVersion') = 'number'
            AND jsonb_typeof(score."evidenceSummary"->'scoringRuleVersion') = 'number'
            THEN jsonb_build_object('scoringVersion', score."evidenceSummary"->'scoringVersion',
              'scoringRuleVersion', score."evidenceSummary"->'scoringRuleVersion',
              'scoringRuleHash', score."evidenceSummary"->'scoringRuleHash') END AS "scoringRevision",
          CASE WHEN NOT score."isInsufficientData" THEN score."overallScore" END AS "overallScore",
          CASE WHEN score."evidenceSummary" #> '{feedbackEvidence,dataTrust,score}' = 'null'::jsonb
            THEN NULL ELSE score."dataTrustScore" END AS "dataTrustScore", score."confidenceLevel", score."isInsufficientData", score."scoredAt" AT TIME ZONE 'UTC' AS "scoredAt",
          CASE WHEN score."isInsufficientData" THEN 'Insufficient Data' ELSE score."evidenceSummary"->>'readiness' END AS readiness,
          CASE WHEN jsonb_typeof(score."evidenceSummary" #> '{ownershipAttribution,bindings}') = 'array'
            THEN jsonb_path_query_array(score."evidenceSummary", '$.ownershipAttribution.bindings[*].platform') ELSE '[]'::jsonb END AS "verifiedPlatforms",
          jsonb_path_exists(COALESCE(score."componentBreakdown", '[]'::jsonb), '$[*] ? (@.isAvailable == true)') AS "evidenceAvailable",
          COALESCE(derived.skills, ARRAY[]::text[]) AS "topSkills",
          ${blind ? Prisma.sql`false` : currentGrant("recruiter_outreach")} AS "canOutreach",
          ${canViewContact ? currentGrant("contact_sharing") : Prisma.sql`false`} AS "canViewContact",
          ${candidateId ? Prisma.sql`score."componentBreakdown"` : Prisma.sql`'[]'::jsonb`} AS components,
          ${candidateId ? Prisma.sql`score."evidenceSummary"->'feedbackEvidence'` : Prisma.sql`NULL::jsonb`} AS coverage
        FROM "CandidateProfile" profile JOIN "User" owner ON owner.id = profile."userId"
        JOIN "RecruiterProfile" viewer ON viewer.id = ${recruiterProfileId}
        ${latestRoleScore}
        ${verifiedSkills}
        WHERE owner.role = 'candidate' AND ${currentGrant("recruiter_discovery")}
          ${query.freshness ? Prisma.sql`AND ${discoveryFreshness(now)} = ${query.freshness}` : Prisma.empty}
          ${candidateId ? Prisma.sql`AND ${alias} = ${candidateId}` : Prisma.empty}
          ${job ? Prisma.sql`AND profile."targetRole" = CAST(${job.targetRole} AS "DeveloperRole")` : Prisma.empty}
          ${query.targetRole ? Prisma.sql`AND profile."targetRole" = CAST(${query.targetRole} AS "DeveloperRole")` : Prisma.empty}
      ), filtered AS (SELECT * FROM assessed WHERE ${Prisma.join(filters, " AND ")})
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        COALESCE((SELECT jsonb_agg(page) FROM (
          SELECT * FROM filtered ORDER BY ${order[query.sort ?? "score"]}, id ASC LIMIT ${limit} OFFSET ${offset}
        ) page), '[]'::jsonb) AS items
    `;
      const scoreIds = items.flatMap(({ scoreId }) =>
        scoreId ? [scoreId] : [],
      );
      const scores = await readSupportedScores(tx, scoreIds);
      const evidence = await loadAssessmentEvidence(tx, scores, now);
      const emptyTrust = evidence.empty().evidence.evidenceTrust;
      const includeMatchSummary = !candidateId && !exportCsv;
      const data = items.map((row) => {
        const assessment = row.scoreId
          ? evidence.byScore.get(row.scoreId)
          : undefined;
        return project(
          row,
          blind,
          job?.requiredSkills ?? [],
          assessment?.evidence.evidenceTrust ?? emptyTrust,
          includeMatchSummary && assessment
            ? summarizeMatch(
                projectComponents(
                  assessment.components,
                  assessment.evidence.componentCoverage,
                ),
                assessment.evidence,
              )
            : undefined,
        );
      });
      if (candidateId && !data.length)
        throw Object.assign(new Error("Candidate not found"), { status: 404 });
      if (exportCsv)
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            action: "recruiter.candidates_exported",
            entityType: "RecruiterProfile",
            entityId: recruiterProfileId,
            metadata: {
              jobId: query.jobId ?? null,
              blindReview: blind,
              exported: data.length,
              truncated: total > limit,
            },
          },
        });
      return {
        data,
        meta: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
