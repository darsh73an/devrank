import {
  CandidateReportEvidenceSchema,
  RecruiterCandidateSchema,
} from "@devrank/contracts";
import { afterEach, expect, it, vi } from "vitest";
import type { Prisma } from "../src/generated/prisma/client";
import {
  evidenceFreshness,
  loadAssessmentEvidence,
} from "../src/services/candidateReports";

import {
  evidenceCsvCells,
  evidenceCsvHeaders,
  serializeCsv,
} from "../src/services/recruiterCsv";

afterEach(() => vi.unstubAllEnvs());

it("uses the configured lifetime boundary and leaves unsupported freshness unknown", () => {
  const observed = new Date("2026-11-30T12:00:00Z");
  const start = observed.getTime();
  expect(evidenceFreshness(observed, 1000, start + 999)).toBe("fresh");
  expect(evidenceFreshness(observed, 1000, start + 1000)).toBe("stale");
  expect(evidenceFreshness(observed, 0, start + 1000)).toBeNull();
  expect(evidenceFreshness(observed, undefined, start + 1000)).toBeNull();
  expect(evidenceFreshness(observed, 1000, start - 1)).toBeNull();
  expect(evidenceFreshness(undefined, 1000, start + 1000)).toBeNull();
});

it("serializes provenance, freshness, ownership and observed failures independently", async () => {
  vi.stubEnv("COLLECTION_CACHE_GITHUB_TTL_MS", "1000");
  vi.stubEnv("COLLECTION_CACHE_REPOSITORY_TTL_MS", "2000");
  vi.stubEnv("COLLECTION_CACHE_CODEFORCES_TTL_MS", "1000");
  const observed = new Date("2026-11-30T12:00:00Z");
  const now = observed.getTime() + 1000;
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
          verifiedAt: observed,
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
    byScore.get("score")?.evidence,
  );
  expect(report.evidenceTrust).toEqual({
    provenance: ["fetched", "self_reported"],
    hasStaleEvidence: true,
    hasUnavailableEvidence: true,
    hasVerifiedDeploymentReachability: true,
  });
  expect(report.verifiedOwnershipPlatforms).toEqual(["leetcode"]);
  expect(
    report.platformSnapshots.map(({ platform, evidenceTrust }) => [
      platform,
      evidenceTrust,
    ]),
  ).toEqual([
    ["codeforces", { provenance: null, freshness: null }],
    ["github", { provenance: "fetched", freshness: "stale" }],
    ["leetcode", { provenance: "self_reported", freshness: null }],
  ]);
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
    freshness: "fresh",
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
      evidenceTrust: { provenance: "fetched", freshness: null },
    },
    {
      id: "reachable",
      url: "https://example.test/",
      status: "verified_reachability",
      evidenceTrust: { provenance: "fetched", freshness: null },
    },
  ]);
  expect(byScore.get("legacy")?.evidence.evidenceTrust).toEqual({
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
      provenance: ["self_reported"],
      hasStaleEvidence: false,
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
    '"candidateReference","name","evidenceProvenance","evidenceFreshness","evidenceAvailability","verifiedOwnershipPlatforms","deploymentReachability"\r\n' +
      `"br_test","' =Example ""Candidate""","Fetched, Self-reported","Stale","Unavailable","leetcode","Verified"\r\n` +
      '"br_legacy","","","","","",""\r\n',
  );
});
