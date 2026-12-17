import {
  DeveloperRoleSchema,
  RepositoryEvidenceSchema,
  type DeveloperRole,
  type PlatformSnapshotSummary,
  type RepositoryEvidence,
} from "@devrank/contracts";
import { createHash } from "node:crypto";
import { analyzeRepository } from "../collectors/github/repositoryAnalyzer";
import {
  signalWeights,
  type Signal,
} from "../collectors/github/repositorySignals";
import type { ScoringEvidence } from "../scoring";

export type BenchmarkCase = {
  id: string;
  role: DeveloperRole;
  evidence: ScoringEvidence;
};

type Pair = {
  category: "fairness" | "sensitivity" | "anti_gaming";
  scenario: string;
  change: string;
  baseline: BenchmarkCase;
  variant: BenchmarkCase;
};

const date = "2026-12-01T12:00:00.000Z";
const roleSignals: Record<DeveloperRole, readonly Signal[]> = {
  sde: ["api_routes", "architecture_layout"],
  frontend: ["frontend_framework", "architecture_layout"],
  backend: [
    "api_routes",
    "backend_framework",
    "database_schema",
    "database_migrations",
  ],
  full_stack: [
    "frontend_framework",
    "backend_framework",
    "api_routes",
    "database_schema",
    "database_migrations",
  ],
};
const qualitySignals = [
  "unit_tests",
  "integration_tests",
  "ci_cd",
  "dockerfile",
  "compose",
  "linting",
  "type_checking",
  "readme",
  "architecture_docs",
] as const;
const sha = (value: string) => createHash("sha1").update(value).digest("hex");

function repository(
  scope: Pick<ScoringEvidence, "candidateProfileId" | "collectionRunId">,
  name: string,
  signals: readonly Signal[],
) {
  const repoFullName = `${scope.candidateProfileId}/${name}`;
  return RepositoryEvidenceSchema.parse({
    ...scope,
    id: name,
    repoFullName,
    repoUrl: `https://github.com/${repoFullName}`,
    description: null,
    primaryLanguage: "TypeScript",
    stars: 0,
    forks: 0,
    isFork: false,
    isDuplicate: false,
    commitCount: 10,
    lastPushedAt: date,
    createdAt: date,
    qualityScore: signals.reduce(
      (sum, signal) => sum + signalWeights[signal],
      0,
    ),
    detectedSignals: {
      signals,
      scanStatus: "complete",
      provenance: { treeSha: sha(repoFullName) },
    },
  });
}

function profile(
  role: DeveloperRole,
  level: "sparse" | "established" | "extensive",
): BenchmarkCase {
  const id = `synthetic-${role.replace("_", "-")}-${level}`;
  const scope = { candidateProfileId: id, collectionRunId: `run-${id}` };
  const coding = {
    sparse: { problemsSolved: 0, contestsParticipated: 0, contestRating: null },
    established: {
      problemsSolved: 80,
      contestsParticipated: 6,
      contestRating: 1450,
    },
    extensive: {
      problemsSolved: 275,
      contestsParticipated: 18,
      contestRating: 1450,
    },
  }[level];
  const signals = [
    ...roleSignals[role],
    ...qualitySignals.slice(
      0,
      {
        sparse: 0,
        established: 3,
        extensive: qualitySignals.length,
      }[level],
    ),
  ];
  const repositories = [
    repository(scope, "project", signals),
    ...(role === "full_stack"
      ? [repository(scope, "supporting", ["unit_tests", "readme"])]
      : []),
  ];
  const snapshot = (
    platform: "github" | "codeforces",
    normalizedMetrics: Record<string, unknown>,
  ): PlatformSnapshotSummary => ({
    ...scope,
    id: platform,
    platform,
    normalizedMetrics,
    collectionMethod: "auto_fetched",
    trustWeight: 1,
    fetchedAt: date,
    createdAt: date,
  });
  const endpoint = "https://deployment.example.test/";
  const isReachable = level !== "sparse";
  return {
    id,
    role,
    evidence: {
      ...scope,
      repositories,
      platformAccounts: (["github", "codeforces"] as const).map((platform) => ({
        candidateProfileId: id,
        platform,
        handle: id,
        manualStats: null,
        isVerified: true,
      })),
      platformSnapshots: [
        snapshot("github", {
          handle: id,
          profileUrl: `https://github.com/${id}`,
          profileCreatedAt: date,
          followers: 0,
          following: 0,
          publicRepositoryCount: repositories.length,
          eligibleRepositoryCount: repositories.length,
          repositoryListingComplete: true,
          languages: null,
          languagesComplete: false,
          commitCount: repositories.reduce(
            (sum, row) => sum + row.commitCount,
            0,
          ),
          commitCountIsLowerBound: false,
          repositories: repositories.map((repo, index) => ({
            ...repo,
            githubRepositoryId: index + 1,
            defaultBranch: "main",
            languages: null,
            commitCountIsLowerBound: false,
            lastCommitAt: date,
            latestCommitSha: sha(repo.repoFullName + "-head"),
          })),
          issues: [],
          provenance: {
            source: "github_rest",
            profileEndpoint: `https://api.github.com/users/${id}`,
            repositoriesEndpoint: `https://api.github.com/users/${id}/repos`,
            commitScope:
              "candidate-authored commits reachable from each default branch",
          },
        }),
        snapshot("codeforces", {
          handle: id,
          ...coding,
          provenance: { source: "codeforces_api" },
        }),
      ],
      deploymentUrls: [endpoint],
      deployments: [
        {
          ...scope,
          id: "deployment",
          url: endpoint,
          isReachable,
          httpStatus: isReachable ? 200 : 404,
          responseTimeMs: 50,
          hasSsl: true,
          verifiedAt: date,
          createdAt: date,
        },
      ],
    },
  };
}

function changeProject(
  row: BenchmarkCase,
  change: (repo: RepositoryEvidence) => RepositoryEvidence,
): ScoringEvidence {
  const [primary, ...others] = row.evidence.repositories ?? [];
  return { ...row.evidence, repositories: [change(primary), ...others] };
}

async function scanSize(row: BenchmarkCase, extraFiles: number) {
  const [primary] = row.evidence.repositories ?? [];
  const files: Record<string, string> = {
    "src/routes.ts":
      'router.get("/tasks", (_request, response) => response.json(listUnfinishedTasks()));',
    "src/tasks.test.ts":
      'test("filters completed tasks", () => { expect(listUnfinishedTasks()).toEqual([]); });',
    "README.md":
      "# Task service\nReturns uncompleted tasks and exercises the selection logic in a focused test. Run the tests after editing route behavior.",
    ...Object.fromEntries(
      Array.from({ length: extraFiles }, (_, i) => [
        `fixtures/record-${i}.json`,
        JSON.stringify({ aggregate: i }),
      ]),
    ),
  };
  const tree = Object.entries(files).map(([path, content]) => ({
    path,
    type: "blob" as const,
    mode: "100644",
    sha: sha(content),
    size: Buffer.byteLength(content),
  }));
  const analysis = await analyzeRepository(
    { tree, truncated: false },
    async ({ path }) => files[path],
    {
      defaultBranch: "main",
      repoUrl: primary.repoUrl,
      commitSha: sha(primary.repoFullName + "-head"),
      treeSha: sha(JSON.stringify(tree)),
    },
  );
  const { detectedSignals, qualityScore, qualityExclusion } = analysis;
  if (qualityScore === null || qualityExclusion)
    throw new Error("Expected a complete benchmark repository scan");
  return changeProject(row, (repo) => ({
    ...repo,
    detectedSignals,
    qualityScore,
  }));
}

export async function createSyntheticBenchmark() {
  const cases: BenchmarkCase[] = [];
  const pairs: Pair[] = [];
  function pair(
    category: Pair["category"],
    scenario: string,
    change: string,
    baseline: BenchmarkCase,
    evidence: ScoringEvidence,
  ) {
    pairs.push({
      category,
      scenario,
      change,
      baseline,
      variant: { ...baseline, id: `${baseline.id}-${scenario}`, evidence },
    });
  }

  for (const role of DeveloperRoleSchema.options) {
    const sparse = profile(role, "sparse");
    const established = profile(role, "established");
    const extensive = profile(role, "extensive");
    cases.push(sparse, established, extensive);
    const full = extensive.evidence;
    const [github, coding] = full.platformSnapshots ?? [];
    const [githubAccount, codingAccount] = full.platformAccounts ?? [];
    pair(
      "fairness",
      "coding_missing",
      "Remove coding account and observation",
      extensive,
      {
        ...full,
        platformAccounts: [githubAccount],
        platformSnapshots: [github],
      },
    );
    pair(
      "fairness",
      "coding_unavailable",
      "Simulate a failed coding fetch with the account still linked",
      extensive,
      {
        ...full,
        platformSnapshots: [github],
      },
    );
    pair(
      "fairness",
      "repository_unavailable",
      "Remove GitHub observations while keeping the linked account",
      extensive,
      {
        ...full,
        platformSnapshots: [coding],
        repositories: [],
      },
    );
    pair(
      "fairness",
      "deployment_unavailable",
      "Keep a submitted endpoint with no observed result",
      extensive,
      {
        ...full,
        deployments: [],
      },
    );
    pair(
      "sensitivity",
      "deployment_omitted",
      "Omit the URL and probe entirely",
      extensive,
      { ...full, deploymentUrls: [], deployments: [] },
    );
    pair(
      "sensitivity",
      "deployment_failure",
      "Receive an HTTP 404 for the same URL",
      extensive,
      {
        ...full,
        deployments: [
          { ...full.deployments![0], isReachable: false, httpStatus: 404 },
        ],
      },
    );
    const base = established.evidence;
    const [repoAccount, practice] = base.platformAccounts!;
    const [repoSnapshot] = base.platformSnapshots!;
    const claim = {
      ...practice,
      isVerified: false,
      manualStats: {
        problemsSolved: 50000,
        contestsParticipated: 10000,
        contestRating: 10000,
      },
    };
    pair(
      "anti_gaming",
      "manual_maximum",
      "Replace established coding evidence with maximum valid unverified totals",
      established,
      {
        ...base,
        platformAccounts: [repoAccount, claim],
        platformSnapshots: [repoSnapshot],
      },
    );
    pair(
      "anti_gaming",
      "manual_mixed",
      "Add an unverified maximum alongside an established fetched platform",
      established,
      {
        ...base,
        platformAccounts: [
          repoAccount,
          practice,
          { ...claim, platform: "leetcode" },
        ],
      },
    );
    pair(
      "anti_gaming",
      "github_proof_missing",
      "Keep observations without a GitHub proof at collection",
      extensive,
      {
        ...full,
        platformAccounts: [
          { ...githubAccount, isVerified: false },
          codingAccount,
        ],
      },
    );
    pair(
      "fairness",
      "private_only",
      "A complete public listing with no public repository to inspect",
      extensive,
      {
        ...full,
        repositories: [],
        platformSnapshots: [
          {
            ...github,
            normalizedMetrics: {
              ...github.normalizedMetrics,
              repositories: [],
              eligibleRepositoryCount: 0,
              publicRepositoryCount: 0,
              commitCount: 0,
            },
          },
          coding,
        ],
      },
    );
    pair(
      "sensitivity",
      "one_positive_solve",
      "Replace extensive coding evidence with one confirmed solve",
      extensive,
      {
        ...full,
        platformSnapshots: [
          github,
          {
            ...coding,
            normalizedMetrics: {
              ...coding.normalizedMetrics,
              problemsSolved: 1,
              contestsParticipated: 0,
              contestRating: null,
            },
          },
        ],
      },
    );
    pair(
      "fairness",
      "squashed_history",
      "Same repository with one authored commit after squashing",
      extensive,
      {
        ...full,
        repositories: full.repositories?.map((repo) => ({
          ...repo,
          commitCount: 1,
        })),
        platformSnapshots: [
          {
            ...github,
            normalizedMetrics: {
              ...github.normalizedMetrics,
              commitCount: full.repositories!.length,
              repositories: (
                github.normalizedMetrics.repositories as Record<
                  string,
                  unknown
                >[]
              ).map((repo) => ({ ...repo, commitCount: 1 })),
            },
          },
          coding,
        ],
      },
    );
    pair(
      "fairness",
      "platform_swap",
      "Switch Codeforces to LeetCode with equal solve, contest and normalized rating contributions",
      extensive,
      {
        ...full,
        platformAccounts: [
          githubAccount,
          { ...codingAccount, platform: "leetcode" },
        ],
        platformSnapshots: [
          github,
          {
            ...coding,
            platform: "leetcode",
            normalizedMetrics: {
              ...coding.normalizedMetrics,
              contestRating: 1700,
              provenance: { source: "leetcode_graphql" },
            },
          },
        ],
      },
    );
    pair(
      "fairness",
      "manual_fallback",
      "Use the same coding totals and rating through the manual fallback",
      extensive,
      {
        ...full,
        platformAccounts: [
          githubAccount,
          {
            ...codingAccount,
            manualStats: {
              problemsSolved: 275,
              contestsParticipated: 18,
              contestRating: 1450,
            },
          },
        ],
        platformSnapshots: [github],
      },
    );
    const small = {
      ...established,
      id: `${established.id}-small-project`,
      evidence: await scanSize(established, 0),
    };
    pair(
      "fairness",
      "repository_size",
      "Run the analyzer on the same three meaningful files with 200 additional fixture files",
      small,
      await scanSize(established, 200),
    );

    pair(
      "sensitivity",
      "one_solve",
      "Increase confirmed solves from 275 to 276",
      extensive,
      {
        ...full,
        platformSnapshots: [
          github,
          {
            ...coding,
            normalizedMetrics: {
              ...coding.normalizedMetrics,
              problemsSolved: 276,
            },
          },
        ],
      },
    );
    const nearFloor = {
      ...established,
      id: `${established.id}-quality-floor`,
      evidence: changeProject(established, (repo) => ({
        ...repo,
        qualityScore: 11,
      })),
    };
    pair(
      "sensitivity",
      "quality_floor",
      "Increase the primary repository quality input from 11 to 12, holding signal availability fixed",
      nearFloor,
      changeProject(nearFloor, (repo) => ({ ...repo, qualityScore: 12 })),
    );

    pair(
      "anti_gaming",
      "trivial_flag",
      "Add a complete-scan trivial implementation flag to isolate the scoring rule",
      extensive,
      changeProject(extensive, (repo) => ({
        ...repo,
        detectedSignals: {
          ...repo.detectedSignals,
          qualityFlags: [
            {
              kind: "trivial_implementation",
              files: [{ path: "src/main.ts", blobSha: sha("stub") }],
            },
          ],
        },
      })),
    );
    pair(
      "anti_gaming",
      "repetitive_history",
      "Add a complete authored-chain unchanged-tree finding",
      extensive,
      changeProject(extensive, (repo) => ({
        ...repo,
        detectedSignals: {
          ...repo.detectedSignals,
          qualityFlags: [
            {
              kind: "limited_commit_diversity",
              comparedPairs: 9,
              unchangedPairs: 9,
              sampleHeadSha: sha(repo.repoFullName + "-head"),
              completeAuthoredChain: true,
            },
          ],
        },
      })),
    );
  }
  return {
    schemaVersion: 1 as const,
    kind: "synthetic" as const,
    datasetId: "devrank-synthetic-v2",
    cases,
    pairs,
  };
}
