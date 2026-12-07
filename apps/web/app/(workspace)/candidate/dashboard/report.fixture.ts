import type { Report } from "./data";

const date = "2026-11-29T12:00:00.000Z";
const commit = "a".repeat(40);
const tree = "b".repeat(40);
const blob = "c".repeat(40);
const baseComponent = {
  isRequired: true,
  isAvailable: true,
  weight: 0.15,
  effectiveWeight: 0.15,
  weightedScore: 0,
  isLowerBound: false,
};
const score = {
  id: "score",
  collectionRunId: "run",
  role: "backend",
  readiness: "Trainable",
  confidenceLevel: "high",
  scoredAt: date,
  overallScore: 67.5,
  isInsufficientData: false,
  dataTrustScore: 0.75,
} as const;

export const assessmentFixture: Report = {
  candidateProfileId: "candidate",
  targetRole: "backend",
  latestScore: {
    ...score,
    explanation: {
      readyThreshold: 75,
      trainableThreshold: 50,
      trustCounts: { fetched: 2, verified: 1, self_reported: 1 },
    },
    componentBreakdown: [
      {
        ...baseComponent,
        key: "apiProjects",
        label: "API Projects",
        rawScore: 90,
        weight: 0.48,
        effectiveWeight: 0.544,
        weightedScore: 48.96,
        status: "observed",
      },
      {
        ...baseComponent,
        key: "projectDepth",
        label: "Project Depth",
        rawScore: 68.16,
        weight: 0.24,
        effectiveWeight: 0.272,
        weightedScore: 18.54,
        status: "observed",
        isLowerBound: true,
      },
      {
        ...baseComponent,
        key: "databaseEvidence",
        label: "Database Evidence",
        rawScore: null,
        status: "missing",
        isAvailable: false,
      },
      {
        ...baseComponent,
        key: "githubActivity",
        label: "GitHub Activity",
        rawScore: null,
        status: "unavailable",
        isAvailable: false,
        isRequired: false,
        weight: 0.1,
        effectiveWeight: 0,
      },
      {
        ...baseComponent,
        key: "testingAndDocker",
        label: "Testing and Docker",
        rawScore: 0,
        weight: 0.03,
        effectiveWeight: 0.034,
        status: "observed",
      },
    ],
    evidenceSummary: {
      platformsLinked: 2,
      verifiedPlatforms: 1,
      repositoriesAnalyzed: 1,
      deploymentsVerified: 1,
      missingRequiredComponents: ["databaseEvidence"],
    },
  },
  difference: {
    currentScoreId: "score",
    priorScoreId: "prior",
    overallScoreDelta: 7.5,
    dataTrustScoreDelta: null,
    components: [],
  },
  history: [
    score,
    {
      ...score,
      id: "prior",
      scoredAt: "2026-11-20T08:00:00.000Z",
      overallScore: 60,
    },
  ],
  feedbackReport: {
    id: "feedback",
    candidateProfileId: "candidate",
    candidateScoreId: "score",
    role: "backend",
    source: "openai",
    advisory: true,
    modelVersion: "openai:fixture",
    generatedAt: date,
    createdAt: date,
    summary:
      "The sampled repository demonstrates API implementation and project structure.",
    strengths: ["API routes include input validation."],
    gaps: ["Database schema evidence is missing from the sample."],
    actionPlan: [
      {
        title: "Add a repeatable database migration",
        description: "Include a migration for the existing data model.",
        priority: "high",
        targetComponent: "databaseEvidence",
      },
    ],
    groundingCitations: [
      {
        sourceType: "score_component",
        sourceId: "apiProjects",
        label: "API Projects",
        detail: "Observed API route evidence.",
      },
    ],
  },
  codeAnalysisReports: [
    {
      repositoryEvidenceId: "repo",
      commitSha: commit,
      treeSha: tree,
      filesAnalyzed: 1,
      source: "deterministic",
      modelVersion: "fixture",
      advisory: true,
      findings: [
        {
          category: "implementation",
          detail: "Structured request-validation logic was observed.",
          file: { path: "src/routes users.ts", blobSha: blob },
        },
      ],
    },
  ],
  evidence: {
    scoreId: "score",
    collectionRunId: "run",
    componentCoverage: [],
    missingPlatforms: [],
    missingRequiredComponents: ["databaseEvidence"],
    platformShortfall: 0,
    repositoryShortfall: 0,
    verifiedOwnershipPlatforms: ["github"],
    platformSnapshots: [
      {
        id: "snapshot",
        platform: "github",
        collectionMethod: "auto_fetched",
        origin: "fetched",
        fetchedAt: date,
        metrics: { publicRepositoryCount: 8 },
      },
    ],
    codingObservations: [
      {
        platform: "leetcode",
        origin: "self_reported",
        snapshotId: null,
        metrics: { problemsSolved: 0, contestRating: null },
      },
    ],
    repositoryEvidences: [
      {
        id: "repo",
        repoFullName: "example/service",
        repoUrl: "https://github.com/example/service",
        commitCount: 16,
        qualityScore: 45,
        origin: "fetched",
        status: "partial",
        commitCountIsLowerBound: false,
        provenance: {
          source: "github_rest",
          commitSha: commit,
          treeSha: tree,
          files: [
            {
              path: "src/routes users.ts",
              blobSha: blob,
              signal: "api_routes",
              basis: "file_contents",
            },
          ],
        },
      },
    ],
    deploymentVerifications: [
      {
        id: "deployment",
        url: "https://project.example.test",
        verifiedAt: date,
        httpStatus: 200,
        hasSsl: true,
        status: "verified_reachability",
      },
    ],
  },
};

export const evaluationFixture = {
  candidateProfileId: "candidate",
  collectionStatus: "collecting",
  progressPercentage: 30,
  latestRun: {
    id: "run-next",
    candidateProfileId: "candidate",
    status: "collecting",
    triggeredBy: null,
    startedAt: date,
    completedAt: null,
    errorMessage: null,
    metadata: null,
    createdAt: date,
    updatedAt: date,
  },
  logs: [
    {
      step: "collecting",
      status: "collecting",
      message: "Collecting platform evidence.",
      timestamp: date,
    },
  ],
  manualFallbackPlatforms: [],
} as const;
