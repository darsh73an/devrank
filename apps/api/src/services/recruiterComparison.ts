import { normalizeSkill } from "@devrank/contracts";
import {
  CandidateEvidenceSummarySchema,
  ComparisonCandidateSchema,
  ScoringRevisionSchema,
  OwnershipAttributionSchema,
  type CompareCandidatesSchema,
} from "@devrank/contracts";
import { z } from "zod";
import {
  createStructuredResponseClient,
  structuredFormat,
} from "../ai/structuredResponse";
import { prisma } from "../db";
import { Prisma, type CandidateScore } from "../generated/prisma/client";
import {
  coverageSchema,
  presentScore,
  loadAssessmentEvidence,
} from "./candidateReports";
import {
  candidateReference,
  reviewComponents,
  currentGrant,
  verifiedSkills,
} from "./recruiterDiscovery";
import { latestRoleScore, readSupportedScores } from "./assessmentEligibility";
import { jobNotFound } from "./recruiterJobs";

type ComparisonRow = Pick<
  CandidateScore,
  | "id"
  | "role"
  | "overallScore"
  | "dataTrustScore"
  | "confidenceLevel"
  | "isInsufficientData"
  | "scoredAt"
  | "componentBreakdown"
  | "evidenceSummary"
> & {
  reference: string;
  assessmentWithheldReason: string | null;
  name: string | null;
  experienceLevel: string | null;
  topSkills: string[];
  canOutreach: boolean;
};

function project(row: ComparisonRow, blindReview: boolean, required: string[]) {
  const facts = CandidateEvidenceSummarySchema.safeParse(
    row.evidenceSummary,
  ).data;
  const coverage = coverageSchema.safeParse(facts?.feedbackEvidence).data;
  const scoringRevision = ScoringRevisionSchema.safeParse(facts).data ?? null;
  const components = reviewComponents(row.componentBreakdown, facts);
  const skills = new Set(row.topSkills.map((skill) => skill.toLowerCase()));
  const assessment = row.id ? presentScore(row) : null;
  return ComparisonCandidateSchema.parse({
    candidateProfileId: row.reference,
    blindReview,
    name: row.name?.trim() || null,
    targetRole: row.role,
    experienceLevel: row.experienceLevel,
    assessmentWithheldReason: row.assessmentWithheldReason,
    overallScore: assessment?.overallScore ?? null,
    readiness: assessment?.readiness ?? null,
    dataTrustScore:
      coverage?.dataTrust?.score === undefined
        ? (assessment?.dataTrustScore ?? null)
        : coverage.dataTrust.score,
    confidenceLevel: assessment?.confidenceLevel ?? null,
    isInsufficientData: assessment?.isInsufficientData ?? true,
    scoredAt: assessment?.scoredAt ?? null,
    evidenceAvailable: components.some(({ status }) => status === "observed"),
    verifiedPlatforms:
      OwnershipAttributionSchema.safeParse(
        facts?.ownershipAttribution,
      ).data?.bindings.map(({ platform }) => platform) ?? [],
    deploymentsVerified: row.id ? (facts?.deploymentsVerified ?? null) : null,
    topSkills: row.topSkills,
    canOutreach: row.canOutreach,
    skillOverlap: {
      matched: required.filter((skill) =>
        skills.has(normalizeSkill(skill).toLowerCase()),
      ),
      missing: required.filter(
        (skill) => !skills.has(normalizeSkill(skill).toLowerCase()),
      ),
    },
    components,
    scoringRevision,
  });
}

async function readComparison(
  recruiterProfileId: string,
  input: z.infer<typeof CompareCandidatesSchema>,
) {
  return prisma.$transaction(
    async (tx) => {
      const job = await tx.jobPosting.findUnique({
        where: { id: input.jobId, recruiterProfileId },
        select: {
          targetRole: true,
          blindReview: true,
          requiredSkills: true,
          minScore: true,
        },
      });
      if (!job) throw jobNotFound();
      const blindReview = job.blindReview || !!input.blindReview;
      const reference = candidateReference(input.jobId, blindReview);
      const rows = await tx.$queryRaw<ComparisonRow[]>`
      SELECT ${reference} AS reference,
        ${blindReview ? Prisma.sql`NULL::text` : Prisma.sql`owner.name`} AS name,
        profile."targetRole" AS role, profile."experienceLevel",
        assessment.reason AS "assessmentWithheldReason", score.id, score."overallScore", score."dataTrustScore", score."confidenceLevel",
        score."isInsufficientData", score."scoredAt", score."componentBreakdown", score."evidenceSummary",
        COALESCE(derived.skills, ARRAY[]::text[]) AS "topSkills",
        ${blindReview ? Prisma.sql`false` : currentGrant("recruiter_outreach")} AS "canOutreach"
      FROM "CandidateProfile" profile
      JOIN "User" owner ON owner.id = profile."userId"
      JOIN "RecruiterProfile" viewer ON viewer.id = ${recruiterProfileId}
      ${latestRoleScore}
      ${verifiedSkills}
      WHERE owner.role = 'candidate' AND ${currentGrant("recruiter_discovery")}
        ${job.minScore === null ? Prisma.empty : Prisma.sql`AND NOT score."isInsufficientData" AND score."overallScore">=${job.minScore}`}
        AND ${reference} IN (${Prisma.join(input.candidateIds)})
    `;
      if (rows.length !== input.candidateIds.length)
        throw Object.assign(new Error("Candidate not found"), { status: 404 });
      if (rows.some(({ role }) => role !== job.targetRole))
        throw Object.assign(new Error("Candidates must match the job role"), {
          status: 409,
        });

      const byReference = new Map(rows.map((row) => [row.reference, row]));
      const evidence = await loadAssessmentEvidence(
        tx,
        await readSupportedScores(
          tx,
          rows.flatMap((row) => (row.id ? [row.id] : [])),
        ),
      );
      const candidates = input.candidateIds.map((id) => {
        const row = byReference.get(id)!;
        return {
          ...project(row, blindReview, job.requiredSkills),
          evidenceTrust: evidence.byScore.get(row.id)?.evidence.evidenceTrust,
        };
      });
      const assessed = candidates.filter(({ scoredAt }) => scoredAt !== null);
      const revisions = new Set(
        assessed.map(({ scoringRevision, components }) =>
          JSON.stringify([
            scoringRevision,
            components
              .map(({ key, weight, isRequired }) => [key, weight, isRequired])
              .sort(),
          ]),
        ),
      );
      if (
        assessed.length > 1 &&
        (revisions.size !== 1 ||
          assessed.some(
            ({ scoringRevision, components }) =>
              !scoringRevision || !components.length,
          ))
      )
        throw Object.assign(
          new Error("Candidate assessments use incompatible scoring rules"),
          { status: 409 },
        );

      return {
        jobId: input.jobId,
        role: job.targetRole,
        blindReview,
        comparableScores:
          assessed.filter(({ overallScore }) => overallScore !== null).length >=
          2,
        candidates,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

type Comparison = Awaited<ReturnType<typeof readComparison>>;

function buildHighlights(comparison: Comparison) {
  return comparison.candidates.flatMap((candidate, index) => {
    const label = `Candidate ${index + 1}`;
    const observed = candidate.components.filter(
      ({ status }) => status === "observed",
    ).length;
    const missing = candidate.components.filter(
      ({ status }) => status === "missing",
    ).length;
    const unavailable = candidate.components.filter(
      ({ status }) => status === "unavailable",
    ).length;
    const matches = candidate.skillOverlap.matched.length;
    const unconfirmed = candidate.skillOverlap.missing.length;
    return [
      `${label} has ${observed} observed score components.`,
      ...(missing + unavailable
        ? [
            `${label} has ${missing} missing and ${unavailable} unavailable components.`,
          ]
        : []),
      ...(matches + unconfirmed > 0
        ? [
            `${label} matches ${matches} job skills with ${unconfirmed} unconfirmed.`,
          ]
        : []),
      ...(candidate.overallScore === null
        ? [`${label} has no usable overall score.`]
        : []),
    ];
  });
}

const selectionSchema = z.strictObject({
  highlightIndexes: z.array(z.number().int()),
});

export async function compareCandidates(
  recruiterProfileId: string,
  input: z.infer<typeof CompareCandidatesSchema>,
) {
  let comparison = await readComparison(recruiterProfileId, input);
  let highlights = buildHighlights(comparison);
  const client = createStructuredResponseClient();
  if (!client)
    return { ...comparison, summary: { source: "deterministic", highlights } };
  const original = JSON.stringify(comparison);
  const result = selectionSchema.safeParse(
    await client.request(
      {
        instructions:
          "Select and order up to five distinct zero-based indexes of the provided technical comparison facts. Use only these facts. Prefer evidence gaps and job skill overlap.",
        input: JSON.stringify(highlights),
        format: structuredFormat("candidate_comparison", selectionSchema),
        maxInputTokens: 4096,
      },
      async () => {
        if (
          JSON.stringify(await readComparison(recruiterProfileId, input)) !==
          original
        )
          throw Object.assign(
            new Error("Candidate comparison changed; retry the request"),
            { status: 409 },
          );
      },
    ),
  );
  comparison = await readComparison(recruiterProfileId, input);
  const indexes = result.data?.highlightIndexes;
  if (
    JSON.stringify(comparison) === original &&
    indexes?.length &&
    indexes.length <= 5 &&
    new Set(indexes).size === indexes.length &&
    indexes.every((index) => index >= 0 && index < highlights.length)
  )
    return {
      ...comparison,
      summary: {
        source: "openai",
        highlights: indexes.map((index) => highlights[index]),
      },
    };

  highlights = buildHighlights(comparison);
  return { ...comparison, summary: { source: "deterministic", highlights } };
}
