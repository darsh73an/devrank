import {
  CandidateReportEvidenceSchema,
  RecruiterCandidateSchema,
  type EvidenceStaleWarning,
} from "@devrank/contracts";
import { afterEach, expect, it, vi } from "vitest";
import type { Prisma } from "../src/generated/prisma/client";
import { loadAssessmentEvidence } from "../src/services/candidateReports";
import { presentFreshness } from "../src/services/evidenceFreshness";
import {
  evidenceCsvCells,
  evidenceCsvHeaders,
  serializeCsv,
} from "../src/services/recruiterCsv";

afterEach(() => vi.unstubAllEnvs());

const dayMs = 86_400_000;
const observed = new Date("2026-11-30T12:00:00Z");
const github = {
  kind: "platform",
  platform: "github",
  thresholdDays: 30,
} as const;
const repository = { kind: "repository", thresholdDays: 90 } as const;
const deployment = { kind: "deployment", thresholdDays: 7 } as const;

it.each<EvidenceStaleWarning>([
  github,
  { kind: "platform", platform: "codeforces", thresholdDays: 14 },
  { kind: "platform", platform: "leetcode", thresholdDays: 30 },
  repository,
  deployment,
])(
  "warns only after the full $thresholdDays-day window for $kind",
  (policy) => {
    const boundary = observed.getTime() + policy.thresholdDays * dayMs;
    expect(presentFreshness(observed, policy, boundary - 1)).toEqual({
      freshness: "fresh",
    });
    expect(presentFreshness(observed, policy, boundary)).toEqual({
      freshness: "fresh",
    });
    expect(presentFreshness(observed, policy, boundary + 1)).toEqual({
      freshness: "stale",
      staleWarning: policy,
    });
  },
);

it("leaves missing, invalid, future and unsupported freshness unknown", () => {
  const now = observed.getTime() - 1;
  for (const date of [null, undefined, new Date(NaN), observed])
    expect(presentFreshness(date, github, now)).toEqual({ freshness: null });
  expect(presentFreshness(observed, undefined, Date.now())).toEqual({
    freshness: null,
  });
});

it("serializes provenance, freshness, ownership and observed failures independently", async () => {
  vi.stubEnv("COLLECTION_CACHE_GITHUB_TTL_MS", "0");
  vi.stubEnv("COLLECTION_CACHE_REPOSITORY_TTL_MS", "0");
  vi.stubEnv("COLLECTION_CACHE_CODEFORCES_TTL_MS", "1000");
  const now = observed.getTime() + 91 * dayMs;
  const scope = { collectionRunId: "run", candidateProfileId: "owner" };
  const other = {
    collectionRunId: "other-run",
    candidateProfileId: "other-owner",
  };
  const tx = {
    platformSnapshot: {
      findMany: vi.fn().mockResolvedValue([
        {
          ...scope,
          id: "github",
          platform: "github",
          collectionMethod: "auto_fetched",
          normalizedMetrics: { publicRepositoryCount: 0 },
          fetchedAt: observed,
        },
        {
          ...scope,
          id: "leetcode",
          platform: "leetcode",
          collectionMethod: "manual_entry",
          normalizedMetrics: { problemsSolved: 0 },
          fetchedAt: observed,
        },
        {
          ...scope,
          id: "codeforces",
          platform: "codeforces",
          collectionMethod: "auto_fetched",
          normalizedMetrics: { contestRating: 1200 },
          fetchedAt: new Date(now - dayMs),
        },
        {
          ...scope,
          id: "codeforces-missing-date",
          platform: "codeforces",
          collectionMethod: "auto_fetched",
          normalizedMetrics: { contestRating: 1200 },
          fetchedAt: null,
        },
        {
          ...scope,
          id: "codeforces-unavailable",
          platform: "codeforces",
          collectionMethod: "auto_fetched",
          normalizedMetrics: { contestRating: null },
          fetchedAt: observed,
        },
      ]),
    },
    repositoryEvidence: {
      findMany: vi.fn().mockResolvedValue([
        {
          ...scope,
          id: "repo",
          repoFullName: "owner/repo",
          commitCount: 2,
          qualityScore: 20,
          detectedSignals: { scanStatus: "partial" },
          createdAt: observed,
        },
        {
          ...other,
          id: "foreign",
          repoFullName: "other/private",
          commitCount: 3,
          qualityScore: 20,
          detectedSignals: { scanStatus: "complete" },
          createdAt: observed,
        },
      ]),
    },
    deploymentVerification: {
      findMany: vi.fn().mockResolvedValue([
        {
          ...scope,
          id: "reachable",
          url: "https://example.test/?token=private",
          isReachable: true,
          httpStatus: 204,
          hasSsl: true,
          verifiedAt: new Date(NaN),
        },
        {
          ...scope,
          id: "failed",
          url: "https://example.test/failed",
          isReachable: false,
          httpStatus: 404,
          hasSsl: true,
          verifiedAt: observed,
        },
        {
          ...scope,
          id: "blocked",
          url: "https://example.test/blocked",
          isReachable: false,
          httpStatus: null,
          hasSsl: true,
          verifiedAt: observed,
        },
      ]),
    },
  } as unknown as Prisma.TransactionClient;

  const { byScore } = await loadAssessmentEvidence(
    tx,
    [
      {
        ...scope,
        id: "score",
        componentBreakdown: [],
        evidenceSummary: {
          ownershipAttribution: {
            status: "incomplete",
            bindings: [
              {
                accountId: "account",
                platform: "leetcode",
                handle: "fixture",
                proofId: "proof",
              },
            ],
          },
          provenance: {
            githubSnapshotId: "github",
            coding: [
              {
                platform: "leetcode",
                source: "self_reported",
                snapshotId: "leetcode",
              },
              {
                platform: "codeforces",
                source: "fetched",
                snapshotId: "codeforces",
              },
              {
                platform: "codeforces",
                source: "fetched",
                snapshotId: "codeforces-missing-date",
              },
              {
                platform: "codeforces",
                source: "fetched",
                snapshotId: "codeforces-unavailable",
              },
              {
                platform: "codewars",
                source: "self_reported",
                snapshotId: null,
              },
            ],
            repositoryEvidenceIds: ["repo", "foreign"],
            deploymentVerificationIds: ["reachable", "failed", "blocked"],
          },
          feedbackEvidence: {
            dataTrust: { verifiedOwnershipPlatforms: ["leetcode"] },
            coding: [
              {
                platform: "leetcode",
                source: "self_reported",
                problemsSolved: 0,
              },
              {
                platform: "codewars",
                source: "self_reported",
                problemsSolved: 4,
              },
            ],
          },
        },
      },
      { ...other, id: "legacy", componentBreakdown: [], evidenceSummary: {} },
    ],
    now,
  );
  const report = CandidateReportEvidenceSchema.parse(
    JSON.parse(JSON.stringify(byScore.get("score")?.evidence)),
  );
  expect(report.evidenceTrust).toEqual({
    freshness: "stale",
    provenance: ["fetched", "self_reported"],
    hasStaleEvidence: true,
    staleWarnings: [github, repository, deployment],
    hasUnavailableEvidence: true,
    hasVerifiedDeploymentReachability: true,
  });
  expect(report.verifiedOwnershipPlatforms).toEqual(["leetcode"]);
  expect(report.ownershipAttributionKnown).toBe(true);
  expect(
    report.platformSnapshots.map(({ id, evidenceTrust }) => [
      id,
      evidenceTrust,
    ]),
  ).toEqual([
    ["codeforces", { provenance: "fetched", freshness: "fresh" }],
    ["codeforces-missing-date", { provenance: "fetched", freshness: null }],
    ["codeforces-unavailable", { provenance: null, freshness: null }],
    [
      "github",
      { provenance: "fetched", freshness: "stale", staleWarning: github },
    ],
    ["leetcode", { provenance: "self_reported", freshness: null }],
  ]);
  expect(
    report.platformSnapshots.find(({ id }) => id === "codeforces-missing-date")
      ?.fetchedAt,
  ).toBeNull();
  expect(report.codingObservations).toMatchObject([
    {
      snapshotId: "leetcode",
      metrics: { problemsSolved: 0 },
      evidenceTrust: { provenance: "self_reported", freshness: null },
    },
    {
      snapshotId: null,
      evidenceTrust: { provenance: "self_reported", freshness: null },
    },
  ]);
  expect(report.repositoryEvidences).toHaveLength(1);
  expect(report.repositoryEvidences[0].evidenceTrust).toEqual({
    provenance: "fetched",
    freshness: "stale",
    staleWarning: repository,
  });
  expect(report.deploymentVerifications).toMatchObject([
    {
      id: "blocked",
      status: "unavailable",
      evidenceTrust: { provenance: null, freshness: null },
    },
    {
      id: "failed",
      status: "observed_failure",
      evidenceTrust: {
        provenance: "fetched",
        freshness: "stale",
        staleWarning: deployment,
      },
    },
    {
      id: "reachable",
      url: "https://example.test/",
      status: "verified_reachability",
      verifiedAt: null,
      evidenceTrust: { provenance: "fetched", freshness: null },
    },
  ]);
  expect(byScore.get("legacy")?.evidence.evidenceTrust).toEqual({
    freshness: "unknown",
    provenance: [],
    hasStaleEvidence: false,
    hasUnavailableEvidence: true,
    hasVerifiedDeploymentReachability: false,
  });
  const legacyReport = CandidateReportEvidenceSchema.parse(
    byScore.get("legacy")!.evidence,
  );
  delete legacyReport.evidenceTrust;
  expect(CandidateReportEvidenceSchema.parse(legacyReport)).toEqual(
    legacyReport,
  );
});

it("accepts legacy recruiter responses and preserves the separate evidence fields in new ones", () => {
  const legacy = {
    candidateProfileId: "br_test",
    blindReview: true,
    name: null,
    email: null,
    targetRole: "backend",
    experienceLevel: null,
    overallScore: 0,
    confidenceLevel: "low",
    dataTrustScore: 0,
    isInsufficientData: false,
    verifiedPlatforms: ["leetcode"],
    topSkills: [],
    canOutreach: false,
    canViewContact: false,
    scoredAt: null,
    readiness: "Needs Growth",
    evidenceAvailable: true,
    skillOverlap: { matched: [], missing: [] },
    components: [],
  };
  expect(RecruiterCandidateSchema.parse(legacy)).toEqual(legacy);
  const current = {
    ...legacy,
    evidenceTrust: {
      provenance: ["fetched"],
      hasStaleEvidence: true,
      staleWarnings: [github, repository],
      hasUnavailableEvidence: false,
      hasVerifiedDeploymentReachability: false,
    },
  };
  expect(RecruiterCandidateSchema.parse(current)).toEqual(current);
});

it("appends distinct evidence columns and preserves CSV escaping and blank unknowns", () => {
  const cells = evidenceCsvCells({
    verifiedPlatforms: ["leetcode"],
    evidenceTrust: {
      provenance: ["fetched", "self_reported"],
      hasStaleEvidence: true,
      hasUnavailableEvidence: true,
      hasVerifiedDeploymentReachability: true,
    },
  });
  expect(
    serializeCsv([
      ["candidateReference", "name", ...evidenceCsvHeaders],
      ["br_test", ' =Example "Candidate"', ...cells],
      ["br_legacy", null, ...evidenceCsvCells({})],
    ]),
  ).toBe(
    '"candidateReference","name","assessmentWithheldReason","evidenceProvenance","evidenceFreshness","evidenceAvailability","verifiedOwnershipPlatforms","deploymentReachability"\r\n' +
      `"br_test","' =Example ""Candidate""","","Fetched, Self-reported","Stale","Unavailable","leetcode","Verified"\r\n` +
      '"br_legacy","","","","","","",""\r\n',
  );
});
