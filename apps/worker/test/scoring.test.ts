import {
  CandidateScoreSchema,
  DeploymentVerificationSchema,
  DeveloperRoleSchema,
  PlatformSnapshotSchema,
  RepositoryEvidenceSchema,
  type CandidateScore,
  type Platform,
  type RepositoryEvidence,
  type ScoreComponentItem,
} from "@devrank/contracts";
import { describe, expect, it } from "vitest";
import { githubMetricsSchema } from "../src/collectors/github/schemas";
import {
  signalWeights,
  type Signal,
} from "../src/collectors/github/repositorySignals";
import {
  compareCandidateScores,
  evaluateComponents,
  type ComponentKey,
  type ScoringEvidence,
} from "../src/scoring";

const run = { candidateProfileId: "candidate", collectionRunId: "current-run" };
const now = "2026-11-28T12:00:00.000Z";
const earlier = "2026-11-27T12:00:00.000Z";

function platform(
  platform: Platform,
  metrics: Record<string, unknown>,
  overrides = {},
) {
  return PlatformSnapshotSchema.parse({
    ...run,
    id: `${platform}-snapshot`,
    platform,
    collectionMethod: "auto_fetched",
    rawPayload: {},
    normalizedMetrics: metrics,
    trustWeight: 1,
    fetchedAt: now,
    createdAt: now,
    ...overrides,
  });
}

function leetcode(metrics: Record<string, unknown>, overrides = {}) {
  return platform(
    "leetcode",
    {
      handle: "candidate",
      provenance: { source: "leetcode_graphql" },
      ...metrics,
    },
    overrides,
  );
}

function account(
  platform: Platform,
  problemsSolved: number | null,
  isVerified = false,
) {
  return {
    candidateProfileId: run.candidateProfileId,
    platform,
    handle: "candidate",
    isVerified,
    manualStats: problemsSolved === null ? null : { problemsSolved },
  };
}

function repo(
  signals: Signal[],
  options: Partial<RepositoryEvidence> = {},
  treeSha = "a".repeat(40),
) {
  return RepositoryEvidenceSchema.parse({
    ...run,
    id: "repo",
    repoFullName: "candidate/project",
    repoUrl: "https://github.com/candidate/project",
    description: null,
    primaryLanguage: "TypeScript",
    stars: 0,
    forks: 0,
    isFork: false,
    isDuplicate: false,
    commitCount: 50,
    lastPushedAt: now,
    createdAt: now,
    ...options,
    qualityScore: signals.reduce((sum, key) => sum + signalWeights[key], 0),
    detectedSignals: {
      signals,
      scanStatus: "complete",
      provenance: { treeSha },
      ...options.detectedSignals,
    },
  });
}

function github(
  repositories: RepositoryEvidence[],
  overrides: Partial<ReturnType<typeof githubMetricsSchema.parse>> = {},
) {
  return platform(
    "github",
    githubMetricsSchema.parse({
      handle: "candidate",
      profileUrl: "https://github.com/candidate",
      profileCreatedAt: earlier,
      followers: 999,
      following: 500,
      publicRepositoryCount: repositories.length,
      eligibleRepositoryCount: repositories.length,
      repositoryListingComplete: true,
      languages: {},
      languagesComplete: true,
      commitCount: 500_000,
      commitCountIsLowerBound: false,
      repositories: repositories.map((record, index) => ({
        githubRepositoryId: index + 1,
        repoFullName: record.repoFullName,
        repoUrl: record.repoUrl,
        description: record.description,
        primaryLanguage: record.primaryLanguage,
        stars: record.stars,
        forks: record.forks,
        lastPushedAt: record.lastPushedAt,
        defaultBranch: "main",
        languages: {},
        commitCount: record.commitCount,
        commitCountIsLowerBound: false,
        lastCommitAt: now,
        latestCommitSha: null,
      })),
      issues: [],
      provenance: {
        source: "github_rest",
        profileEndpoint: "https://api.github.com/users/candidate",
        repositoriesEndpoint: "https://api.github.com/users/candidate/repos",
        commitScope:
          "candidate-authored commits reachable from each default branch",
      },
      ...overrides,
    }),
  );
}

function deployment(overrides = {}) {
  return DeploymentVerificationSchema.parse({
    ...run,
    id: "deployment",
    url: "https://example.com/",
    isReachable: true,
    httpStatus: 200,
    hasSsl: true,
    responseTimeMs: 100,
    verifiedAt: now,
    createdAt: now,
    ...overrides,
  });
}

const signals: Signal[] = [
  "frontend_framework",
  "api_routes",
  "database_schema",
  "unit_tests",
  "ci_cd",
  "dockerfile",
  "readme",
];
const project = repo(signals);
const coding = leetcode({
  problemsSolved: 100,
  easySolved: 60,
  mediumSolved: 30,
  hardSolved: 10,
  contestsParticipated: 10,
  contestRating: 1700,
});
const evidence = {
  ...run,
  platformSnapshots: [coding, github([project])],
  repositories: [project],
  deployments: [deployment()],
};

function component(key: ComponentKey, input: ScoringEvidence) {
  return DeveloperRoleSchema.options
    .flatMap((role) => evaluateComponents(role, input).components)
    .find((item) => item.key === key);
}

const exactScores: Record<ComponentKey, number> = {
  codingProfile: 44.17,
  projectDepth: 54,
  githubActivity: 60,
  frameworkRepos: 83.08,
  deployedProjects: 50,
  apiProjects: 90,
  databaseEvidence: 60,
  testingAndDocker: 61.54,
};

const roleKeys = [
  [
    "sde",
    ["codingProfile", "projectDepth", "testingAndDocker", "githubActivity"],
  ],
  [
    "frontend",
    [
      "frameworkRepos",
      "deployedProjects",
      "projectDepth",
      "githubActivity",
      "codingProfile",
    ],
  ],
  [
    "backend",
    [
      "apiProjects",
      "projectDepth",
      "databaseEvidence",
      "testingAndDocker",
      "githubActivity",
      "codingProfile",
    ],
  ],
  [
    "full_stack",
    [
      "frameworkRepos",
      "apiProjects",
      "deployedProjects",
      "projectDepth",
      "databaseEvidence",
      "testingAndDocker",
      "codingProfile",
    ],
  ],
] as const;

describe("component scoring", () => {
  it.each(roleKeys)(
    "scores exact %s components in role order",
    (role, keys) => {
      expect(evaluateComponents(role, evidence).components).toEqual(
        keys.map((key) => ({
          key,
          score: exactScores[key],
          status: "observed",
          isLowerBound: false,
          notes: expect.any(String),
        })),
      );
    },
  );

  it("bounds a trivial repository contribution and leaves other evidence and partial scans alone", () => {
    const flagged = repo(signals, {
      detectedSignals: RepositoryEvidenceSchema.shape.detectedSignals.parse({
        signals,
        qualityFlags: [
          {
            kind: "trivial_implementation",
            files: [{ path: "main.ts", blobSha: "b".repeat(40) }],
          },
        ],
      }),
    });
    const evidenceFor = (...repositories: RepositoryEvidence[]) => ({
      ...evidence,
      platformSnapshots: [coding, github(repositories)],
      repositories,
    });
    expect(component("projectDepth", evidenceFor(flagged))?.score).toBe(10);
    expect(component("codingProfile", evidenceFor(flagged))).toEqual(
      component("codingProfile", evidence),
    );
    const legitimate = repo(
      signals,
      { id: "other", repoFullName: "candidate/small" },
      "c".repeat(40),
    );
    expect(
      component("projectDepth", evidenceFor(flagged, legitimate))?.score,
    ).toBe(54);
    expect(
      component(
        "projectDepth",
        evidenceFor({
          ...flagged,
          detectedSignals: {
            ...flagged.detectedSignals,
            scanStatus: "partial",
          },
        }),
      )?.score,
    ).toBe(54);
  });

  it("distinguishes absent sources, failed collection and authoritative zero", () => {
    const missing = evaluateComponents("full_stack", run);
    expect(
      missing.components.every(
        ({ status, score }) => status === "missing" && score === null,
      ),
    ).toBe(true);
    expect(missing.dataTrust).toMatchObject({ status: "missing", score: null });
    const unavailable = evaluateComponents("full_stack", {
      ...run,
      platformAccounts: [account("leetcode", null), account("github", null)],
      deploymentUrls: ["https://example.com"],
    });
    expect(
      unavailable.components.every(
        ({ status, score }) => status === "unavailable" && score === null,
      ),
    ).toBe(true);
    expect(unavailable.dataTrust).toMatchObject({
      status: "unavailable",
      score: null,
    });
    const zeros = evaluateComponents("full_stack", {
      ...run,
      platformSnapshots: [
        leetcode({
          problemsSolved: 0,
          contestsParticipated: 0,
          contestRating: null,
        }),
        github([]),
      ],
      deployments: [deployment({ isReachable: false, httpStatus: 404 })],
    });
    expect(
      zeros.components.every(
        ({ status, score }) => status === "observed" && score === 0,
      ),
    ).toBe(true);
    expect(zeros.dataTrust).toMatchObject({
      score: 1,
      counts: { fetched: 2, verified: 1, self_reported: 0 },
    });
  });

  it("caps the strongest observations and ignores aggregate commits and popularity", () => {
    const max = repo(Object.keys(signalWeights) as Signal[], {
      commitCount: 500,
    });
    const input = {
      ...run,
      repositories: [max],
      platformSnapshots: [
        github([max]),
        leetcode({
          problemsSolved: 1000,
          contestsParticipated: 99,
          contestRating: 3000,
        }),
      ],
    };
    for (const key of Object.keys(exactScores).filter(
      (key) => key !== "deployedProjects",
    ) as ComponentKey[]) {
      expect(component(key, input)).toMatchObject({
        score: 100,
        isLowerBound: false,
      });
    }
    expect(
      component("githubActivity", { ...run, platformSnapshots: [github([])] }),
    ).toMatchObject({ score: 0 });
  });

  it.each([
    [1, 2.8],
    [10, 28],
    [100, 100],
  ])(
    "credits %i candidate-authored commits at the recency boundary",
    (commitCount, score) => {
      const record = repo(signals, { commitCount });
      expect(
        component("githubActivity", {
          ...run,
          platformSnapshots: [github([record])],
          repositories: [record],
        }),
      ).toMatchObject({ score });
    },
  );

  it("uses the authored commit timestamp and the snapshot clock", () => {
    const current = github([project]);
    const metrics = githubMetricsSchema.parse(current.normalizedMetrics);
    metrics.repositories[0].lastCommitAt = "2025-11-28T12:00:00.000Z";
    expect(
      component("githubActivity", {
        ...run,
        repositories: [project],
        platformSnapshots: [{ ...current, normalizedMetrics: metrics }],
      }),
    ).toMatchObject({ score: 40, isLowerBound: false });
    metrics.repositories[0].lastCommitAt = "2027-11-28T12:00:00.000Z";
    expect(
      component("githubActivity", {
        ...run,
        repositories: [project],
        platformSnapshots: [{ ...current, normalizedMetrics: metrics }],
      }),
    ).toMatchObject({ score: 40, isLowerBound: true });
  });

  it("rejects impossible difficulty splits and anchors Codeforces ratings", () => {
    expect(
      component("codingProfile", {
        ...run,
        platformSnapshots: [
          leetcode({ problemsSolved: 10, mediumSolved: 10, hardSolved: 20 }),
        ],
      }),
    ).toMatchObject({ score: 2.33, isLowerBound: true });
    const codeforces = (contestRating: number) =>
      platform("codeforces", {
        provenance: { source: "codeforces_api" },
        problemsSolved: 0,
        contestsParticipated: 20,
        contestRating,
      });
    expect(
      component("codingProfile", {
        ...run,
        platformSnapshots: [codeforces(800)],
      }),
    ).toMatchObject({ score: 10 });
    expect(
      component("codingProfile", {
        ...run,
        platformSnapshots: [codeforces(1450)],
      }),
    ).toMatchObject({ score: 20 });
    expect(
      component("codingProfile", {
        ...run,
        platformSnapshots: [codeforces(2100)],
      }),
    ).toMatchObject({ score: 30 });
  });

  it("does not score dependency-only, README-only or bare-route repositories as projects", () => {
    const records = [
      repo(
        [
          "frontend_framework",
          "backend_framework",
          "database_dependency",
          "readme",
        ],
        { commitCount: 200 },
      ),
      repo(
        ["readme"],
        { id: "readme", repoFullName: "candidate/readme", commitCount: 1000 },
        "b".repeat(40),
      ),
      repo(
        ["api_routes"],
        { id: "route", repoFullName: "candidate/route", commitCount: 1000 },
        "c".repeat(40),
      ),
    ];
    const input = {
      ...run,
      platformSnapshots: [github(records)],
      repositories: records,
    };
    for (const key of [
      "projectDepth",
      "githubActivity",
      "frameworkRepos",
      "apiProjects",
      "databaseEvidence",
      "testingAndDocker",
    ] as const) {
      expect(component(key, input)).toMatchObject({
        status: "observed",
        score: 0,
      });
    }
  });

  it("weights tests, CI and containers per project without pooling separate repositories", () => {
    const unit = repo(["unit_tests"]);
    const integration = repo(
      ["integration_tests"],
      { id: "integration", repoFullName: "candidate/integration" },
      "b".repeat(40),
    );
    const ci = repo(
      ["ci_cd", "dockerfile", "compose"],
      { id: "ci", repoFullName: "candidate/ci" },
      "c".repeat(40),
    );
    const all = repo([
      "unit_tests",
      "integration_tests",
      "ci_cd",
      "dockerfile",
      "compose",
    ]);
    expect(
      component("testingAndDocker", { ...run, repositories: [unit] }),
    ).toMatchObject({ score: 23.08 });
    expect(
      component("testingAndDocker", { ...run, repositories: [integration] }),
    ).toMatchObject({ score: 26.92 });
    expect(
      component("testingAndDocker", {
        ...run,
        repositories: [unit, integration, ci],
      }),
    ).toMatchObject({ score: 50 });
    expect(
      component("testingAndDocker", { ...run, repositories: [all] }),
    ).toMatchObject({ score: 100 });
    expect(
      component("databaseEvidence", {
        ...run,
        repositories: [repo(["database_schema"])],
      }),
    ).toMatchObject({ score: 12 });
    expect(
      component("databaseEvidence", {
        ...run,
        repositories: [repo(["database_migrations"])],
      }),
    ).toMatchObject({ score: 6 });
  });

  it("keeps confirmed live scan signals when authored commit counts are unavailable", () => {
    const snapshot = github([project]);
    const metrics = githubMetricsSchema.parse(snapshot.normalizedMetrics);
    metrics.repositories[0].commitCount = null;
    const input: ScoringEvidence = {
      ...run,
      github: {
        snapshot: { ...snapshot, normalizedMetrics: metrics },
        repositoryScans: [
          {
            repoFullName: project.repoFullName,
            qualityScore: project.qualityScore,
            detectedSignals: project.detectedSignals,
            deduplicationKey: `github-tree:${"a".repeat(40)}`,
            evidence: null,
          },
        ],
      },
    };
    expect(component("projectDepth", input)).toMatchObject({
      score: 54,
      isLowerBound: false,
    });
    expect(component("githubActivity", input)).toMatchObject({
      status: "unavailable",
      score: null,
    });
  });

  it("reports category-specific scan failures and incomplete listing coverage", () => {
    const record = repo(["frontend_framework", "unit_tests"], {
      detectedSignals: {
        ...project.detectedSignals,
        signals: ["frontend_framework", "unit_tests"],
        scanStatus: "partial",
        qualityScoreIsLowerBound: true,
        signalAvailability: {
          integration_tests: "unavailable",
          api_routes: "missing",
          database_schema: "unavailable",
          database_migrations: "missing",
        },
      },
    });
    const input = {
      ...run,
      platformSnapshots: [github([record])],
      repositories: [record],
    };
    expect(component("frameworkRepos", input)).toMatchObject({
      status: "observed",
      score: 24.62,
      isLowerBound: true,
    });
    expect(component("testingAndDocker", input)).toMatchObject({
      status: "observed",
      score: 23.08,
      isLowerBound: true,
    });
    expect(component("apiProjects", input)).toMatchObject({
      status: "observed",
      score: 0,
    });
    expect(component("databaseEvidence", input)).toMatchObject({
      status: "unavailable",
      score: null,
    });
    expect(
      component("apiProjects", {
        ...input,
        platformSnapshots: [github([record], { eligibleRepositoryCount: 2 })],
      }),
    ).toMatchObject({ status: "unavailable", score: null });
  });

  it("honors collector exclusions as well as duplicate, fork and tree identity", () => {
    const starter = repo(
      Object.keys(signalWeights) as Signal[],
      { id: "starter", repoFullName: "candidate/starter" },
      "b".repeat(40),
    );
    const copied = {
      ...project,
      id: "copy",
      repoFullName: "candidate/z-copy",
      commitCount: 500,
    };
    const duplicate = {
      ...starter,
      id: "duplicate",
      repoFullName: "candidate/dupe",
      isDuplicate: true,
    };
    const fork = {
      ...starter,
      id: "fork",
      repoFullName: "candidate/fork",
      isFork: true,
    };
    const all = [project, starter, copied, duplicate, fork];
    const input = {
      ...evidence,
      repositories: all,
      platformSnapshots: [
        coding,
        github(all, {
          repositoryScan: {
            limit: 10,
            attemptedCount: all.length,
            evidenceCount: 1,
            exclusions: [
              {
                githubRepositoryId: 2,
                repoFullName: starter.repoFullName,
                reason: "starter_template",
                provenance: { repoUrl: starter.repoUrl },
              },
            ],
          },
        }),
      ],
    };
    expect(evaluateComponents("sde", input)).toEqual(
      evaluateComponents("sde", evidence),
    );
  });

  it("uses one capped reachability signal and the latest outcome per submitted endpoint", () => {
    const http = deployment({ url: "http://example.com/", hasSsl: false });
    expect(
      component("deployedProjects", { ...run, deployments: [http, http] }),
    ).toMatchObject({ score: 40, isLowerBound: false });
    const stale = deployment({
      id: "stale",
      url: "https://EXAMPLE.com/a?x=1",
      verifiedAt: earlier,
    });
    const failed = deployment({
      url: "http://example.com/a/",
      isReachable: false,
      httpStatus: 404,
    });
    expect(
      component("deployedProjects", { ...run, deployments: [stale, failed] }),
    ).toMatchObject({ score: 0 });
    expect(
      component("deployedProjects", {
        ...run,
        deployments: [
          deployment(),
          deployment({ url: "https://another.example", id: "another" }),
        ],
      }),
    ).toMatchObject({ score: 50 });
    expect(
      component("deployedProjects", {
        ...run,
        deployments: [http],
        deploymentUrls: ["https://example.com", "https://pending.example"],
      }),
    ).toMatchObject({ score: 40, isLowerBound: true });
  });

  it.each([null, 200, 302, 503])(
    "treats interrupted deployment probes with status %s as unavailable",
    (httpStatus) => {
      const verification = deployment({ isReachable: false, httpStatus });
      expect(
        component("deployedProjects", {
          ...run,
          deployments: [
            verification,
            { verification, failureReason: "timeout" },
          ],
        }),
      ).toMatchObject({ score: null, status: "unavailable" });
    },
  );

  it("excludes stale and foreign inputs and is stable with reordered evidence and a resume", () => {
    const extra = {
      ...evidence,
      repositories: [
        project,
        { ...project, candidateProfileId: "other", qualityScore: 100 },
      ],
      platformSnapshots: [
        leetcode(
          { problemsSolved: 10_000 },
          { collectionRunId: "earlier-run" },
        ),
        ...evidence.platformSnapshots,
      ],
      deployments: [
        deployment({ candidateProfileId: "other" }),
        ...evidence.deployments,
      ],
      resume: {
        url: "https://example.com/resume.pdf",
        extractedSkills: ["React"],
      },
    };
    const reordered = {
      ...extra,
      platformSnapshots: [...extra.platformSnapshots].reverse(),
      deployments: [...extra.deployments].reverse(),
      repositories: [...extra.repositories].reverse(),
    };
    expect(evaluateComponents("full_stack", extra)).toEqual(
      evaluateComponents("full_stack", evidence),
    );
    expect(evaluateComponents("full_stack", reordered)).toEqual(
      evaluateComponents("full_stack", extra),
    );
  });
});

describe("data trust", () => {
  it("reports unavailable persisted scans without a usable tree identity", () => {
    const unkeyed = {
      ...project,
      detectedSignals: { ...project.detectedSignals, provenance: {} },
    };
    const result = evaluateComponents("sde", {
      ...run,
      repositories: [unkeyed],
    });
    expect(
      result.components.find(({ key }) => key === "projectDepth"),
    ).toMatchObject({
      status: "unavailable",
      score: null,
    });
    expect(result.dataTrust).toMatchObject({
      status: "unavailable",
      score: null,
    });
  });

  it("counts fetched, verified and manual evidence once and leaves ownership metadata separate", () => {
    const manual = platform(
      "leetcode",
      { problemsSolved: 999 },
      { collectionMethod: "manual_entry" },
    );
    const input = {
      ...evidence,
      platformAccounts: [
        account("leetcode", 999, true),
        account("github", null, true),
        account("codeforces", 0, true),
        account("codechef", null, true),
      ],
      platformSnapshots: [...evidence.platformSnapshots, coding, manual],
      deployments: [
        deployment(),
        deployment({ id: "alias", url: "https://alias.example" }),
      ],
    };
    const score = evaluateComponents("sde", input);
    expect(score.dataTrust).toEqual({
      score: 0.75,
      status: "observed",
      counts: { fetched: 2, verified: 1, self_reported: 1 },
      verifiedOwnershipPlatforms: [
        "github",
        "leetcode",
        "codeforces",
        "codechef",
      ],
    });
    expect(score.components[0].score).toBe(44.17);
    const unverified = evaluateComponents("sde", {
      ...input,
      platformAccounts: input.platformAccounts.map((linked) => ({
        ...linked,
        isVerified: false,
      })),
    });
    expect(unverified.components).toEqual(score.components);
    expect(unverified.dataTrust).toEqual({
      ...score.dataTrust,
      verifiedOwnershipPlatforms: [],
    });
  });

  it("falls back to manual stats, even for verified owners, when fetched scoring fields are unavailable", () => {
    const input = {
      ...run,
      platformAccounts: [account("leetcode", 150, true)],
      platformSnapshots: [
        leetcode({ problemsSolved: null, contestsParticipated: null }),
      ],
    };
    expect(evaluateComponents("sde", input)).toMatchObject({
      components: [
        expect.objectContaining({ score: 35 }),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      ],
      dataTrust: {
        score: 0,
        status: "observed",
        counts: { fetched: 0, verified: 0, self_reported: 1 },
        verifiedOwnershipPlatforms: ["leetcode"],
      },
    });
  });

  it("does not turn a fetched observed zero into manual credit or use unlabelled hybrid stats", () => {
    const input = {
      ...run,
      platformAccounts: [account("leetcode", 999, true)],
      platformSnapshots: [
        leetcode({
          problemsSolved: 0,
          contestsParticipated: 0,
          contestRating: null,
        }),
      ],
    };
    expect(component("codingProfile", input)).toMatchObject({
      status: "observed",
      score: 0,
    });
    expect(evaluateComponents("sde", input).dataTrust.score).toBe(1);
    const hybrid = {
      ...run,
      platformSnapshots: [
        platform(
          "codewars",
          { problemsSolved: 999 },
          { collectionMethod: "hybrid" },
        ),
      ],
    };
    expect(component("codingProfile", hybrid)).toMatchObject({
      status: "unavailable",
      score: null,
    });
  });

  it("uses the strongest coding platform without adding repeated counts across platforms", () => {
    const stats = {
      ...run,
      platformAccounts: [
        account("codewars", 150),
        account("atcoder", 150),
        account("gfg", 150),
      ],
    };
    const score = evaluateComponents("backend", stats);
    expect(
      score.components.find(({ key }) => key === "codingProfile"),
    ).toMatchObject({ score: 35 });
    expect(score.dataTrust).toMatchObject({
      score: 0,
      counts: { self_reported: 3 },
    });
  });
});

function breakdown(
  key: string,
  rawScore: number,
  effectiveWeight: number,
  isAvailable = true,
): ScoreComponentItem {
  return {
    key,
    label: key,
    rawScore,
    weight: 0.5,
    effectiveWeight,
    weightedScore: rawScore * effectiveWeight,
    isRequired: false,
    isAvailable,
  };
}

function snapshot(options: Partial<CandidateScore> = {}) {
  return CandidateScoreSchema.parse({
    ...run,
    role: "sde",
    id: "current-score",
    overallScore: 65.125,
    confidenceLevel: "medium",
    dataTrustScore: 2 / 3,
    isInsufficientData: false,
    componentBreakdown: [
      breakdown("projectDepth", 45, 0.5),
      breakdown("codingProfile", 85.25, 0.5),
    ],
    evidenceSummary: { scoringVersion: 1, scoringRuleVersion: 1 },
    createdAt: now,
    scoredAt: now,
    ...options,
  });
}

const previous = snapshot({
  id: "previous-score",
  collectionRunId: "previous-run",
  overallScore: 76,
  dataTrustScore: 0.5,
  createdAt: earlier,
  scoredAt: earlier,
  componentBreakdown: [
    breakdown("codingProfile", 76, 1),
    breakdown("projectDepth", 0, 0, false),
  ],
});

describe("run-over-run score differences", () => {
  it("computes signed differences with availability and effective-weight changes", () => {
    expect(compareCandidateScores(snapshot(), previous)).toEqual({
      currentScoreId: "current-score",
      priorScoreId: "previous-score",
      overallScoreDelta: -10.88,
      dataTrustScoreDelta: 0.166667,
      components: [
        {
          key: "codingProfile",
          previousAvailable: true,
          currentAvailable: true,
          rawScoreDelta: 9.25,
          weightedScoreDelta: -33.38,
          effectiveWeightDelta: -0.5,
        },
        {
          key: "projectDepth",
          previousAvailable: false,
          currentAvailable: true,
          rawScoreDelta: null,
          weightedScoreDelta: null,
          effectiveWeightDelta: 0.5,
        },
      ],
    });
  });

  it("accepts older compatible snapshots without version metadata", () => {
    const summary = {
      platformsLinked: 1,
      verifiedPlatforms: 0,
      repositoriesAnalyzed: 1,
      deploymentsVerified: 0,
      missingRequiredComponents: [],
    };
    const current = snapshot({ evidenceSummary: summary });
    const prior = snapshot({
      ...previous,
      evidenceSummary: summary,
      overallScore: current.overallScore,
      dataTrustScore: current.dataTrustScore,
      componentBreakdown: [...current.componentBreakdown].reverse(),
    });
    expect(compareCandidateScores(current, prior)).toMatchObject({
      overallScoreDelta: 0,
      dataTrustScoreDelta: 0,
      components: [
        expect.objectContaining({ rawScoreDelta: 0 }),
        expect.objectContaining({ rawScoreDelta: 0 }),
      ],
    });
  });

  it.each([
    ["candidate", { candidateProfileId: "different" }],
    ["role", { role: "frontend" }],
    ["run", { collectionRunId: run.collectionRunId }],
    ["time", { scoredAt: now }],
    ["insufficient data", { isInsufficientData: true }],
    [
      "rule version",
      {
        evidenceSummary: { ...previous.evidenceSummary, scoringRuleVersion: 2 },
      },
    ],
    [
      "scorer version",
      { evidenceSummary: { ...previous.evidenceSummary, scoringVersion: 2 } },
    ],
    [
      "component set",
      {
        componentBreakdown: [
          breakdown("other", 76, 1),
          previous.componentBreakdown[1],
        ],
      },
    ],
    [
      "duplicate component keys",
      {
        componentBreakdown: [
          previous.componentBreakdown[0],
          previous.componentBreakdown[0],
        ],
      },
    ],
    [
      "base weights",
      {
        componentBreakdown: [
          { ...previous.componentBreakdown[0], weight: 0.6 },
          previous.componentBreakdown[1],
        ],
      },
    ],
    [
      "required flags",
      {
        componentBreakdown: [
          { ...previous.componentBreakdown[0], isRequired: true },
          previous.componentBreakdown[1],
        ],
      },
    ],
  ] as [string, Partial<CandidateScore>][])(
    "rejects incompatible %s",
    (_reason, options) => {
      expect(
        compareCandidateScores(
          snapshot(),
          snapshot({ ...previous, ...options }),
        ),
      ).toBeNull();
    },
  );

  it("returns no difference without a prior score", () => {
    expect(compareCandidateScores(snapshot(), null)).toBeNull();
  });
});
