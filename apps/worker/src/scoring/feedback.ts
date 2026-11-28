import { createHash } from "node:crypto";
import {
  CandidateReadinessSchema,
  ConfidenceLevelSchema,
  DeveloperRoleSchema,
  FeedbackReportSchema,
  PlatformSchema,
} from "@devrank/contracts";
import { z } from "zod";
import {
  signalWeights,
  type Signal,
} from "../collectors/github/repositorySignals";

export const componentLabels = {
  codingProfile: "Coding Profile",
  projectDepth: "Project Depth",
  githubActivity: "GitHub Activity",
  frameworkRepos: "Framework Repos",
  deployedProjects: "Deployed Projects",
  apiProjects: "API Projects",
  databaseEvidence: "Database Evidence",
  testingAndDocker: "Testing/CI/Docker",
} as const;

const componentKeys = z.enum(
  Object.keys(componentLabels) as [
    keyof typeof componentLabels,
    ...(keyof typeof componentLabels)[],
  ],
);
const signals = z.enum(Object.keys(signalWeights) as [Signal, ...Signal[]]);
const count = z.number().int().nonnegative();
const score = z.number().min(0).max(100);
const coverage = z.enum(["observed", "missing", "unavailable"]);

const feedbackEvidenceSchema = z.object({
  role: DeveloperRoleSchema,
  readiness: CandidateReadinessSchema,
  overallScore: score.nullable(),
  confidenceLevel: ConfidenceLevelSchema,
  scoringVersion: count,
  scoringRuleVersion: count,
  readyThreshold: score,
  dataTrust: z.object({
    score: z.number().min(0).max(1).nullable(),
    status: coverage,
    counts: z.object({ fetched: count, verified: count, self_reported: count }),
    verifiedOwnershipPlatforms: z.array(PlatformSchema),
  }),
  missingPlatforms: z.array(PlatformSchema),
  platformShortfall: count,
  repositoryShortfall: count,
  observedPlatforms: z.array(PlatformSchema),
  components: z.array(
    z.object({
      key: componentKeys,
      status: coverage,
      rawScore: score.nullable(),
      effectiveWeight: z.number().min(0).max(1),
      isRequired: z.boolean(),
      isLowerBound: z.boolean(),
    }),
  ),
  coding: z.array(
    z.object({
      platform: PlatformSchema,
      source: z.enum(["fetched", "self_reported"]),
      problemsSolved: count.nullish(),
      problemsSolvedIsLowerBound: z.boolean().optional(),
      easySolved: count.nullish(),
      mediumSolved: count.nullish(),
      hardSolved: count.nullish(),
      contestsParticipated: count.nullish(),
      contestRating: z.number().nullish(),
    }),
  ),
  repositories: z.array(
    z.object({
      qualityScore: score,
      commitCount: count.nullable(),
      commitCountIsLowerBound: z.boolean(),
      qualityScoreIsLowerBound: z.boolean(),
      signals: z.array(signals),
      unavailableSignals: z.array(signals),
    }),
  ),
  repositoryCoverageIncomplete: z.boolean(),
  deployments: z.array(
    z.object({
      outcome: z.enum(["reachable", "failed", "unavailable"]),
      hasSsl: z.boolean(),
      httpStatus: z.number().int().min(100).max(599).nullable(),
    }),
  ),
  deploymentCoverageIncomplete: z.boolean(),
});

export type FeedbackEvidence = z.infer<typeof feedbackEvidenceSchema>;

/** Project storage data onto a closed set of numeric facts and known enum values. */
export function buildFeedbackEvidence(input: unknown): FeedbackEvidence {
  return feedbackEvidenceSchema.parse(input);
}

export function hashScoringData(value: unknown) {
  const serialized = JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : entry,
  );
  return createHash("sha256").update(serialized).digest("hex");
}

export const FALLBACK_MODEL_VERSION = "deterministic-v1";

export const deterministicFeedbackSchema = FeedbackReportSchema.pick({
  summary: true,
  strengths: true,
  gaps: true,
  actionPlan: true,
  groundingCitations: true,
});

const improvement: Record<keyof typeof componentLabels, string> = {
  codingProfile:
    "Record current problem-solving and contest activity on a supported coding platform.",
  projectDepth:
    "Build a project with an implemented feature and supporting tests that a repository scan can detect.",
  githubActivity:
    "Make substantive commits on the default branch of a qualifying repository.",
  frameworkRepos:
    "Show a frontend framework in a repository with a working implementation.",
  deployedProjects:
    "Provide a project URL that returns a successful HTTPS response.",
  apiProjects: "Implement and test API routes in a repository.",
  databaseEvidence:
    "Commit the database schema and migration files alongside the implementation.",
  testingAndDocker:
    "Add working tests, CI checks, and container configuration to a project.",
};

export function buildDeterministicFeedback(evidence: FeedbackEvidence) {
  const { readiness, overallScore, components, readyThreshold } = evidence;
  const positive = components.filter(
    (item) =>
      item.rawScore !== null &&
      item.rawScore >= readyThreshold &&
      item.rawScore > 0,
  );
  const gaps = components.filter((item) =>
    item.rawScore === null ? item.isRequired : item.rawScore < readyThreshold,
  );
  const missingBaseline = overallScore === null;
  return deterministicFeedbackSchema.parse({
    summary: missingBaseline
      ? "Insufficient Data. Collect the minimum evidence required for this role."
      : `${readiness}. The developer score is ${overallScore}/100.`,
    strengths: positive.map(
      ({ key, rawScore }) => `${componentLabels[key]} scored ${rawScore}/100.`,
    ),
    gaps: [
      ...(missingBaseline
        ? ["The assessment is missing baseline evidence."]
        : []),
      ...gaps.map(({ key, rawScore }) =>
        rawScore === null
          ? `Required evidence for ${componentLabels[key]} is unavailable.`
          : `${componentLabels[key]} scored ${rawScore}/100.`,
      ),
    ],
    actionPlan: [
      ...(missingBaseline
        ? [
            {
              title: "Collect baseline evidence",
              description:
                [
                  evidence.missingPlatforms.length &&
                    `Collect evidence from ${evidence.missingPlatforms.join(", ")}.`,
                  evidence.platformShortfall &&
                    `Provide ${evidence.platformShortfall} additional observed platform(s).`,
                  evidence.repositoryShortfall &&
                    `Provide ${evidence.repositoryShortfall} additional scanned repository record(s).`,
                ]
                  .filter(Boolean)
                  .join(" ") ||
                "Collect evidence for a weighted scoring component.",
              priority: "high",
            },
          ]
        : []),
      ...gaps.map(({ key, isRequired }) => ({
        title: `Improve ${componentLabels[key]}`,
        description: improvement[key],
        priority: isRequired ? "high" : "medium",
        targetComponent: key,
      })),
    ],
    groundingCitations: components
      .filter(({ rawScore }) => rawScore !== null)
      .map(({ key, rawScore, isLowerBound }) => ({
        sourceType: "score_component",
        label: componentLabels[key],
        detail: `${rawScore}/100${isLowerBound ? " confirmed (lower bound)" : ""}.`,
      })),
  });
}
