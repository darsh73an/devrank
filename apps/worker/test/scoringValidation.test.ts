import { readFileSync } from "node:fs";
import { RoleScoringRuleSchema } from "@devrank/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { ROLE_SCORING_RULE_SEEDS_V1 } from "../../api/prisma/scoringRules";
import { assessCandidate } from "../src/scoring/assessment";
import { readinessMetrics, scoreMetrics } from "../src/validation/metrics";
import { buildValidationReport } from "../src/validation/report";
import { parseReviewedDataset } from "../src/validation/reviewed";
import { createSyntheticBenchmark } from "../src/validation/synthetic";

const date = "2026-12-01T12:00:00.000Z";
const rules = ROLE_SCORING_RULE_SEEDS_V1.map((rule) =>
  RoleScoringRuleSchema.parse({
    ...rule,
    id: `seed-rule-${rule.role}-v1`,
    isActive: true,
    createdAt: date,
    updatedAt: date,
  }),
);
let benchmark: Awaited<ReturnType<typeof createSyntheticBenchmark>>;
beforeAll(async () => {
  benchmark = await createSyntheticBenchmark();
});

describe("validation metrics", () => {
  it("computes MAE, RMSE and average-rank Spearman with ties", () => {
    const result = scoreMetrics([
      { predicted: 10, reference: 20 },
      { predicted: 10, reference: 20 },
      { predicted: 20, reference: 10 },
    ]);
    expect(result).toEqual({ n: 3, mae: 10, rmse: 10, spearman: -1 });
    expect(
      scoreMetrics([
        { predicted: 0, reference: 0 },
        { predicted: 4, reference: 2 },
      ]),
    ).toEqual({ n: 2, mae: 1, rmse: Math.SQRT2, spearman: null });
    expect(
      scoreMetrics(Array(3).fill({ predicted: 10, reference: 20 })).spearman,
    ).toBeNull();
    expect(scoreMetrics([])).toEqual({
      n: 0,
      mae: null,
      rmse: null,
      spearman: null,
    });
  });

  it("includes abstentions in the confusion matrix and handles undefined rates", () => {
    const result = readinessMetrics([
      { reference: "Ready", predicted: "Ready" },
      { reference: "Ready", predicted: "Insufficient Data" },
      { reference: "Trainable", predicted: "Ready" },
      { reference: "Trainable", predicted: "Trainable" },
    ]);
    expect(result.matrix).toEqual([
      [1, 0, 0, 1],
      [1, 1, 0, 0],
      [0, 0, 0, 0],
    ]);
    expect(result.abstained).toBe(1);
    expect(result.perClass).toEqual([
      {
        label: "Ready",
        precision: 0.5,
        recall: 0.5,
        f1: 0.5,
        support: 2,
        predicted: 2,
      },
      {
        label: "Trainable",
        precision: 1,
        recall: 0.5,
        f1: 2 / 3,
        support: 2,
        predicted: 1,
      },
      {
        label: "Needs Growth",
        precision: null,
        recall: null,
        f1: null,
        support: 0,
        predicted: 0,
      },
    ]);
  });
});

describe("versioned offline benchmark", () => {
  it("reproduces the versioned synthetic report without reference labels", async () => {
    const report = buildValidationReport({ ...benchmark, rules });
    const published = JSON.parse(
      readFileSync(
        new URL("../../../docs/validation/synthetic-v2.json", import.meta.url),
        "utf8",
      ),
    );
    expect(report).toEqual(published);
    expect(report).toEqual(
      buildValidationReport({ ...(await createSyntheticBenchmark()), rules }),
    );
    expect(report.dataset).toMatchObject({
      kind: "synthetic",
      baseCases: 12,
      pairedComparisons: 76,
      humanReferences: 0,
    });
    for (const role of report.roles) {
      expect(role.references).toEqual({ score: 0, readiness: 0 });
      expect(role.policies).toEqual([
        expect.objectContaining({ scoreMetrics: null, readinessMetrics: null }),
        expect.objectContaining({ scoreMetrics: null, readinessMetrics: null }),
        expect.objectContaining({ scoreMetrics: null, readinessMetrics: null }),
      ]);
    }
  });

  it("keeps absent, unavailable and measured-zero inputs distinguishable", () => {
    const rule = rules.find(({ role }) => role === "sde")!;
    const cases = ["coding_missing", "coding_unavailable"].map(
      (scenario) =>
        benchmark.pairs.find(
          (row) => row.variant.role === "sde" && row.scenario === scenario,
        )!.variant,
    );
    cases.push(
      benchmark.cases.find(({ id }) => id === "synthetic-sde-sparse")!,
    );
    expect(
      cases.map(({ evidence }) => {
        const score = assessCandidate(rule, evidence);
        const component =
          score.evidenceSummary.feedbackEvidence.components.find(
            ({ key }) => key === "codingProfile",
          )!;
        return {
          status: component.status,
          score: component.rawScore,
          version: score.evidenceSummary.scoringVersion,
        };
      }),
    ).toEqual([
      { status: "missing", score: null, version: 2 },
      { status: "unavailable", score: null, version: 2 },
      { status: "observed", score: 0, version: 2 },
    ]);
  });

  it("keeps an analyzed three-file implementation eligible and stable as fixture size increases", () => {
    for (const { baseline, variant } of benchmark.pairs.filter(
      ({ scenario }) => scenario === "repository_size",
    )) {
      const rule = rules.find(({ role }) => role === baseline.role)!;
      for (const testCase of [baseline, variant]) {
        const repository = testCase.evidence.repositories![0];
        expect(repository.detectedSignals.qualityFlags).toBeUndefined();
        expect(repository.qualityScore).toBeGreaterThanOrEqual(12);
        expect(
          assessCandidate(rule, testCase.evidence).isInsufficientData,
        ).toBe(false);
      }
      expect(assessCandidate(rule, baseline.evidence).overallScore).toBe(
        assessCandidate(rule, variant.evidence).overallScore,
      );
    }
  });

  it("distinguishes deployment reweighting from a recorded HTTP failure at the Frontend readiness cutoff", () => {
    const { baseline, variant } = benchmark.pairs.find(
      (pair) =>
        pair.scenario === "deployment_unavailable" &&
        pair.baseline.role === "frontend",
    )!;
    const rule = rules.find(({ role }) => role === "frontend")!;
    const observed = assessCandidate(rule, baseline.evidence);
    const unavailable = assessCandidate(rule, variant.evidence);
    const [deployment] = baseline.evidence.deployments!;
    const failed = assessCandidate(rule, {
      ...baseline.evidence,
      deployments: [{ ...deployment, isReachable: false, httpStatus: 404 }],
    });
    const component = (score: typeof observed) =>
      score.componentBreakdown.find(({ key }) => key === "deployedProjects");

    expect(observed).toMatchObject({
      overallScore: 69.38,
      evidenceSummary: { readiness: "Trainable" },
    });
    expect(component(observed)).toMatchObject({
      rawScore: 50,
      effectiveWeight: 0.25,
      weightedScore: 12.5,
      isAvailable: true,
    });
    expect(unavailable).toMatchObject({
      overallScore: 75.83,
      evidenceSummary: { readiness: "Ready" },
    });
    expect(component(unavailable)).toMatchObject({
      effectiveWeight: 0,
      isAvailable: false,
    });
    expect(
      unavailable.evidenceSummary.feedbackEvidence.components,
    ).toContainEqual(
      expect.objectContaining({
        key: "deployedProjects",
        status: "unavailable",
        rawScore: null,
      }),
    );
    expect(failed).toMatchObject({
      overallScore: 56.88,
      evidenceSummary: { readiness: "Trainable" },
    });
    expect(component(failed)).toMatchObject({
      rawScore: 0,
      effectiveWeight: 0.25,
      isAvailable: true,
    });
    expect(
      [observed, unavailable, failed].map(
        ({ dataTrustScore }) => dataTrustScore,
      ),
    ).toEqual([1, 1, 1]);
  });

  it.each(rules)(
    "keeps unsupported probes neutral and never rewards dropping positive coding for $role",
    (rule) => {
      const pair = (scenario: string) =>
        benchmark.pairs.find(
          (row) => row.scenario === scenario && row.baseline.role === rule.role,
        )!;
      const external = (scenario: string) =>
        assessCandidate(rule, pair(scenario).variant.evidence, 3);
      const supported = assessCandidate(
        rule,
        pair("deployment_omitted").baseline.evidence,
        3,
      );
      expect(supported.isInsufficientData).toBe(false);
      for (const scenario of [
        "deployment_omitted",
        "deployment_failure",
        "deployment_unavailable",
      ])
        expect(external(scenario)).toEqual(supported);
      const missing = external("coding_missing");
      const low = external("one_positive_solve");
      expect(low.isInsufficientData).toBe(false);
      expect(missing.overallScore).toBeLessThanOrEqual(low.overallScore);
      expect(missing.isInsufficientData).toBe(rule.role === "sde");
      expect(external("coding_unavailable").isInsufficientData).toBe(true);
      expect(external("private_only").isInsufficientData).toBe(true);
      expect(external("github_proof_missing").isInsufficientData).toBe(true);
      const mixed = pair("manual_mixed");
      expect(external("manual_mixed")).toEqual(
        assessCandidate(rule, mixed.baseline.evidence, 3),
      );
      const practiceOnly = {
        ...mixed.baseline.evidence,
        platformAccounts: [
          ...mixed.baseline.evidence.platformAccounts!,
          {
            ...mixed.variant.evidence.platformAccounts![2],
            platform: "codewars" as const,
            isVerified: true,
          },
        ],
      };
      expect(assessCandidate(rule, practiceOnly, 3)).toEqual(
        external("manual_mixed"),
      );
      const manual = pair("manual_maximum");
      const onlyClaim = {
        ...manual.variant.evidence,
        repositories: [],
        platformSnapshots: [],
      };
      expect(assessCandidate(rule, onlyClaim, 3).isInsufficientData).toBe(true);
      const extreme = external("manual_maximum");
      expect(extreme.evidenceSummary.feedbackEvidence.coding).toEqual([]);
      expect(extreme.overallScore).toBeLessThanOrEqual(
        assessCandidate(rule, manual.baseline.evidence, 3).overallScore,
      );
      const audited =
        rule.role === "sde"
          ? [42.98, 70.32]
          : rule.role === "backend"
            ? [69.21, 79.46]
            : null;
      if (audited)
        expect(
          [manual.baseline, manual.variant].map(
            (row) => assessCandidate(rule, row.evidence, 2).overallScore,
          ),
        ).toEqual(audited);
    },
  );

  it("uses the exact pre-B3 policy and leaves supplied evidence untouched", () => {
    const rule = rules.find(({ role }) => role === "backend")!;
    const pair = (scenario: string) =>
      benchmark.pairs.find(
        (row) => row.variant.role === "backend" && row.scenario === scenario,
      )!;
    const trivial = pair("trivial_flag");
    const evidenceBefore = structuredClone(trivial.variant.evidence);
    const v1 = assessCandidate(rule, trivial.variant.evidence, 1);
    const v2 = assessCandidate(rule, trivial.variant.evidence, 2);
    expect(v1.overallScore).toBe(
      assessCandidate(rule, trivial.baseline.evidence, 1).overallScore,
    );
    expect(v1.isInsufficientData).toBe(false);
    expect(v2.isInsufficientData).toBe(true);
    expect(v2.evidenceSummary.feedbackEvidence.repositoryShortfall).toBe(1);
    expect(
      v2.componentBreakdown.find(({ key }) => key === "projectDepth")?.rawScore,
    ).toBe(10);
    expect(assessCandidate(rule, trivial.variant.evidence)).toEqual(v2);
    expect(trivial.variant.evidence).toEqual(evidenceBefore);

    const repetitive = pair("repetitive_history");
    const activity = (sample: typeof repetitive.variant, version: 1 | 2) =>
      assessCandidate(rule, sample.evidence, version).componentBreakdown.find(
        ({ key }) => key === "githubActivity",
      )!.rawScore;
    expect(activity(repetitive.variant, 1)).toBe(
      activity(repetitive.baseline, 1),
    );
    expect(activity(repetitive.variant, 2)).toBe(
      activity(repetitive.baseline, 2) - 5,
    );
  });
});

function reviewedInput() {
  // Arithmetic test input only. This is never included in the published benchmark.
  const rule = rules.find(({ role }) => role === "backend")!;
  return {
    kind: "human_reviewed",
    schemaVersion: 1,
    datasetId: "unit-test-only",
    rubricVersion: "test-rubric",
    rules: [rule],
    cases: Array.from({ length: 6 }, (_, index) => ({
      id: `case-${index}`,
      role: rule.role,
      consentConfirmedAt: date,
      evidence: {
        candidateProfileId: `private-alias-${index}`,
        collectionRunId: `run-${index}`,
      },
    })),
    references: Array.from({ length: 6 }, (_, index) => ({
      caseId: `case-${index}`,
      score: index,
      readiness: "Trainable",
      reviewerIds: ["blinded-reviewer-a", "blinded-reviewer-b"],
      reviewedAt: date,
    })),
  };
}

describe("reviewed dataset workflow", () => {
  it("joins and aggregates references without emitting case or reviewer records", () => {
    const report = buildValidationReport(parseReviewedDataset(reviewedInput()));
    expect(report.dataset).toMatchObject({
      kind: "human_reviewed",
      humanReferences: 6,
    });
    expect(report.roles[0].policies[0]).toMatchObject({
      scored: 0,
      abstained: 6,
      scorePairs: 0,
      scoreMetrics: null,
      readinessMetrics: {
        n: 6,
        abstained: 6,
        matrix: [
          [0, 0, 0, 0],
          [0, 0, 0, 6],
          [0, 0, 0, 0],
        ],
      },
    });
    expect(JSON.stringify(report)).not.toMatch(
      /private-alias|blinded-reviewer|"case-0"/,
    );
  });

  it("uses the same scored rows for both policies' matched numeric metrics", () => {
    const input = reviewedInput();
    const { baseline, variant } = benchmark.pairs.find(
      (row) =>
        row.scenario === "trivial_flag" && row.baseline.role === "backend",
    )!;
    const cases = input.cases.map((row, index) => {
      const fixture = index === 5 ? variant.evidence : baseline.evidence;
      const scope = row.evidence;
      return {
        ...row,
        evidence: {
          ...fixture,
          ...scope,
          platformAccounts: fixture.platformAccounts?.map((account) => ({
            ...account,
            candidateProfileId: scope.candidateProfileId,
          })),
          platformSnapshots: fixture.platformSnapshots?.map((snapshot) => ({
            ...snapshot,
            ...scope,
          })),
          repositories: fixture.repositories?.map((repo) => ({
            ...repo,
            ...scope,
          })),
          deployments: fixture.deployments?.map((deployment) => ({
            ...deployment,
            ...scope,
          })),
        },
      };
    });
    const [v1, v2] = buildValidationReport(
      parseReviewedDataset({ ...input, cases }),
    ).roles[0].policies;
    expect(v1.scoreMetrics?.n).toBe(6);
    expect(v2.scoreMetrics?.n).toBe(5);
    expect(v1.commonScoreMetrics?.n).toBe(5);
    expect(v1.commonScoreMetrics).toEqual(v2.commonScoreMetrics);
    expect(v2.commonScoreMetrics?.spearman).toBeNull();
    expect(v2.readinessMetrics?.abstained).toBe(1);
  });

  it("checks distinct reviewer codes, post-review consent, duplicate candidates and evidence scope", () => {
    const input = reviewedInput();
    const [reference, ...rest] = input.references;
    const [sample, ...otherCases] = input.cases;
    expect(() =>
      parseReviewedDataset({
        ...input,
        references: [{ ...reference, reviewerIds: ["same", "same"] }, ...rest],
      }),
    ).toThrow();
    expect(() =>
      parseReviewedDataset({
        ...input,
        references: [
          { ...reference, reviewedAt: "2026-12-02T12:00:00.000Z" },
          ...rest,
        ],
      }),
    ).toThrow();
    expect(() =>
      parseReviewedDataset({
        ...input,
        cases: [
          sample,
          { ...otherCases[0], evidence: sample.evidence },
          ...otherCases.slice(1),
        ],
      }),
    ).toThrow();
    expect(() =>
      parseReviewedDataset({
        ...input,
        cases: [
          {
            ...sample,
            evidence: {
              ...sample.evidence,
              platformAccounts: [
                {
                  platform: "github",
                  candidateProfileId: "somebody-else",
                  handle: "dev",
                  isVerified: false,
                  manualStats: null,
                },
              ],
            },
          },
          ...otherCases,
        ],
      }),
    ).toThrow();
  });
});

it.each(rules)(
  "isolates HackerRank claims, GitLab mirrors and outages for $role",
  (rule) => {
    const base = benchmark.pairs.find(
      (row) =>
        row.scenario === "deployment_omitted" &&
        row.baseline.role === rule.role,
    )!.baseline.evidence;
    const [github, coding] = base.platformAccounts!;
    const [snapshot, practice] = base.platformSnapshots!;
    const expected = assessCandidate(rule, base, 3);
    const lab = { ...github, platform: "gitlab" as const };
    const claim = {
      ...github,
      platform: "hackerrank" as const,
      isVerified: false,
      manualStats: {
        problemsSolved: 50000,
        contestsParticipated: 10000,
        certifications: "private credential",
      },
    };
    const copies = base.repositories!.map((repo, index) => ({
      ...repo,
      id: "lab-" + index,
      repoUrl: repo.repoUrl.replace("github.com", "gitlab.com"),
      detectedSignals: {
        ...repo.detectedSignals,
        provenance: {
          ...(repo.detectedSignals.provenance as object),
          source: "gitlab_rest",
          commitSha: "f".repeat(40),
        },
      },
    }));
    const labSnapshot = {
      ...snapshot,
      id: "lab",
      platform: lab.platform,
      normalizedMetrics: {
        handle: lab.handle,
        repositoryListingComplete: true,
        eligibleRepositoryCount: copies.length,
        repositoryScan: { exclusions: [] },
        provenance: { source: "gitlab_rest" },
        repositories: copies.map((repo, i) => ({
          ...repo,
          githubRepositoryId: i + 1,
          defaultBranch: "main",
          languages: null,
          commitCount: null,
          commitCountIsLowerBound: false,
          lastCommitAt: null,
          latestCommitSha: "f".repeat(40),
          projectCommitCount: 10000,
          projectCommitCountIsLowerBound: true,
          languagePercentages: {},
          lastActivityAt: date,
          lastProjectCommitAt: date,
        })),
      },
    };
    const mixed = {
      ...base,
      platformAccounts: [github, coding, lab, claim],
      platformSnapshots: [snapshot, practice, labSnapshot],
      repositories: [...base.repositories!, ...copies],
    };
    const score = assessCandidate(rule, mixed, 3);
    expect(score.overallScore).toBe(expected.overallScore);
    expect(score.evidenceSummary.provenance.repositoryEvidenceIds).toEqual(
      expected.evidenceSummary.provenance.repositoryEvidenceIds,
    );
    expect(score.evidenceSummary.feedbackEvidence.observedPlatforms).toContain(
      "gitlab",
    );
    expect(JSON.stringify(score)).not.toContain("private credential");
    expect(
      assessCandidate(
        rule,
        {
          ...mixed,
          platformAccounts: [
            github,
            coding,
            { ...lab, isVerified: false },
            claim,
          ],
        },
        3,
      ),
    ).toEqual(expected);
    const only = {
      ...mixed,
      platformAccounts: [coding, lab, claim],
      platformSnapshots: [practice, labSnapshot],
      repositories: copies,
    };
    expect(assessCandidate(rule, only, 3).isInsufficientData).toBe(
      rule.role !== "full_stack",
    );
    expect(
      assessCandidate(rule, { ...only, platformSnapshots: [practice] }, 3)
        .isInsufficientData,
    ).toBe(true);
    expect(
      assessCandidate(
        rule,
        {
          ...only,
          repositories: copies.map((repo) => ({
            ...repo,
            detectedSignals: {
              ...repo.detectedSignals,
              provenance: {
                ...repo.detectedSignals.provenance,
                commitSha: "e".repeat(40),
              },
            },
          })),
        },
        3,
      ).isInsufficientData,
    ).toBe(true);
  },
);
