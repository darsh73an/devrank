import type { DeveloperRole } from "@devrank/contracts";
import {
  signalWeights,
  type Signal,
} from "../collectors/github/repositorySignals";
import {
  prepareDeployments,
  preparePlatforms,
  type ScoringEvidence,
} from "./evidence";
import {
  hasImplementation,
  hasSignal,
  hasTrivialImplementation,
  implementationSignals,
  prepareRepositories,
  qualityUnavailable,
  signalUnavailable,
  type RepositoryEvidenceSet,
} from "./repositories";

export type { ScoringEvidence } from "./evidence";
export {
  compareCandidateScores,
  type CandidateScoreDifference,
} from "./differences";

export const SCORING_VERSION = 2;
// Preserve the exploratory formula and its feedback cache across rollout.
export const SUPPORTED_SCORING_VERSION = 3;
export type ScoringVersion =
  1 | typeof SCORING_VERSION | typeof SUPPORTED_SCORING_VERSION;

export const roleComponents = {
  sde: ["codingProfile", "projectDepth", "testingAndDocker", "githubActivity"],
  frontend: [
    "frameworkRepos",
    "deployedProjects",
    "projectDepth",
    "githubActivity",
    "codingProfile",
  ],
  backend: [
    "apiProjects",
    "projectDepth",
    "databaseEvidence",
    "testingAndDocker",
    "githubActivity",
    "codingProfile",
  ],
  full_stack: [
    "frameworkRepos",
    "apiProjects",
    "deployedProjects",
    "projectDepth",
    "databaseEvidence",
    "testingAndDocker",
    "codingProfile",
  ],
} as const satisfies Record<DeveloperRole, readonly string[]>;

export type ComponentKey = (typeof roleComponents)[DeveloperRole][number];

export type ComponentScore = { notes: string } & (
  | { status: "observed"; score: number; isLowerBound: boolean }
  | { status: "missing" | "unavailable"; score: null; isLowerBound: false }
);

const roundScore = (score: number) => Math.round(score * 100) / 100;
const fraction = (value: number, cap: number) =>
  Math.max(0, Math.min(1, value / cap));

function result(
  score: number,
  expected: boolean,
  incomplete: boolean,
  notes: string,
): ComponentScore {
  if (score > 0 || (expected && !incomplete)) {
    return {
      status: "observed",
      score: roundScore(score),
      isLowerBound: incomplete && score < 100,
      notes,
    };
  }
  return incomplete
    ? {
        status: "unavailable",
        score: null,
        isLowerBound: false,
        notes: "Collection did not establish a score for this component.",
      }
    : {
        status: "missing",
        score: null,
        isLowerBound: false,
        notes: "No evidence source was supplied for this component.",
      };
}

function scoreCodingProfile({
  coding,
  codingUnavailable,
}: ReturnType<typeof preparePlatforms>) {
  let strongest = 0;
  let notes = "No scored coding activity was found on the observed platforms.";
  let incomplete = codingUnavailable;
  for (const { platform, metrics, source } of coding) {
    const total = metrics.problemsSolved ?? 0;
    const medium = metrics.mediumSolved ?? 0;
    const hard = metrics.hardSolved ?? 0;
    const difficultyValid = (metrics.easySolved ?? 0) + medium + hard <= total;
    const solved = total + (difficultyValid ? 0.5 * medium + hard : 0);
    const contests = metrics.contestsParticipated ?? 0;
    const rating = metrics.contestRating ?? 0;
    const ratingFraction =
      platform === "codeforces"
        ? fraction(rating - 800, 1300)
        : platform === "leetcode"
          ? fraction(rating - 1200, 1000)
          : 0;
    const score =
      70 * fraction(solved, 300) +
      10 * fraction(contests, 20) +
      20 * ratingFraction;
    if (score > strongest) {
      strongest = score;
      notes = `${platform} (${source}): ${solved} weighted solves, ${contests} scored contests, ${roundScore(20 * ratingFraction)} rating points.`;
    }
    incomplete ||=
      source === "fetched" &&
      (metrics.problemsSolved == null ||
        metrics.problemsSolvedIsLowerBound === true ||
        metrics.manualFallbackRequired === true ||
        (metrics.contestsParticipated == null && !!metrics.issues?.length) ||
        (contests > 0 && metrics.contestRating == null) ||
        !difficultyValid);
  }
  return result(strongest, coding.length > 0, incomplete, notes);
}

type Repository = RepositoryEvidenceSet["repositories"][number];
const projectQualityFloor = 12;

function bestRepository(
  catalog: RepositoryEvidenceSet["activity"],
  evaluate: (repo: Repository) => number,
  incomplete: (repo: Repository) => boolean,
  basis: string,
  version: ScoringVersion,
): ComponentScore {
  let best = 0;
  let repoName: string | undefined;
  for (const repo of catalog.repositories) {
    const rawScore = evaluate(repo);
    const score =
      version >= 2 && hasTrivialImplementation(repo)
        ? Math.min(rawScore, 10)
        : rawScore;
    if (score > best) {
      best = score;
      repoName = repo.repoFullName;
    }
  }
  return result(
    best,
    catalog.hasEvidence,
    catalog.incomplete || catalog.repositories.some(incomplete),
    repoName
      ? `${repoName} had the strongest ${basis}.`
      : `No qualifying ${basis} was observed.`,
  );
}

function projectEligible(repo: Repository) {
  return repo.qualityScore >= projectQualityFloor && hasImplementation(repo);
}

function projectIncomplete(repo: Repository) {
  return (
    qualityUnavailable(repo) ||
    (!hasImplementation(repo) &&
      implementationSignals.some((signal) => signalUnavailable(repo, signal)))
  );
}

function scoreGithubActivity(
  catalog: RepositoryEvidenceSet["activity"],
  version: ScoringVersion,
): ComponentScore {
  const dayMs = 86_400_000;
  const age = (repo: Repository) =>
    (Date.parse(catalog.fetchedAt ?? "") -
      Date.parse(repo.lastCommitAt ?? "")) /
    dayMs;
  return bestRepository(
    catalog,
    (repo) => {
      if (!projectEligible(repo) || !repo.commitCount) return 0;
      const days = age(repo);
      const recency =
        days >= 0 && days <= 365
          ? 20 * (1 - days / 365) * fraction(repo.commitCount, 10)
          : 0;
      const score = 80 * fraction(repo.commitCount, 100) + recency;
      const repetitiveHistory =
        version >= 2 &&
        repo.detectedSignals.scanStatus === "complete" &&
        !repo.commitCountIsLowerBound &&
        repo.detectedSignals.qualityFlags?.some(
          (flag) =>
            flag.kind === "limited_commit_diversity" &&
            flag.completeAuthoredChain,
        );
      return repetitiveHistory ? score - Math.min(5, score * 0.25) : score;
    },
    (repo) =>
      projectIncomplete(repo) ||
      (projectEligible(repo) &&
        (repo.commitCount === null ||
          repo.commitCountIsLowerBound ||
          ((repo.commitCount ?? 0) > 0 && !(age(repo) >= 0)))),
    "candidate-authored activity on an eligible default branch",
    version,
  );
}

const engineeringSignals = [
  "unit_tests",
  "integration_tests",
  "ci_cd",
  "dockerfile",
  "compose",
] as const;
const engineeringMaximum = engineeringSignals.reduce(
  (total, signal) => total + signalWeights[signal],
  0,
);

function repositoryScores(
  catalog: RepositoryEvidenceSet,
  version: ScoringVersion,
) {
  const withSignal = (signal: Signal, cap: number, basis: string) =>
    bestRepository(
      catalog,
      (repo) =>
        projectEligible(repo) && hasSignal(repo, signal)
          ? 100 * fraction(repo.qualityScore, cap)
          : 0,
      (repo) =>
        signalUnavailable(repo, signal) ||
        (hasSignal(repo, signal) && projectIncomplete(repo)),
      basis,
      version,
    );
  return {
    projectDepth: bestRepository(
      catalog,
      (repo) => (projectEligible(repo) ? repo.qualityScore : 0),
      projectIncomplete,
      "implementation depth",
      version,
    ),
    githubActivity: scoreGithubActivity(catalog.activity, version),
    frameworkRepos: withSignal(
      "frontend_framework",
      65,
      "frontend framework project",
    ),
    apiProjects: withSignal(
      "api_routes",
      60,
      "API project with scanned routes",
    ),
    databaseEvidence: bestRepository(
      catalog,
      (repo) => {
        const depth =
          60 * Number(hasSignal(repo, "database_schema")) +
          40 * Number(hasSignal(repo, "database_migrations"));
        return depth * fraction(repo.qualityScore, 40);
      },
      (repo) =>
        signalUnavailable(repo, "database_schema") ||
        signalUnavailable(repo, "database_migrations") ||
        ((hasSignal(repo, "database_schema") ||
          hasSignal(repo, "database_migrations")) &&
          qualityUnavailable(repo)),
      "database schema and migration evidence",
      version,
    ),
    testingAndDocker: bestRepository(
      catalog,
      (repo) =>
        (100 *
          engineeringSignals.reduce(
            (sum, signal) =>
              sum + (hasSignal(repo, signal) ? signalWeights[signal] : 0),
            0,
          )) /
        engineeringMaximum,
      (repo) =>
        engineeringSignals.some((signal) => signalUnavailable(repo, signal)),
      "testing, CI and container evidence on one project",
      version,
    ),
  };
}

function dataTrust(
  platforms: ReturnType<typeof preparePlatforms>,
  repositories: ReturnType<typeof repositoryScores>,
  deployment: ReturnType<typeof prepareDeployments>,
) {
  const githubComponents = Object.values(repositories);
  const githubObserved = githubComponents.some(
    (component) => component.status === "observed",
  );
  const counts = {
    fetched: Number(githubObserved),
    verified: Number(deployment.observed),
    self_reported: 0,
  };
  for (const { source } of platforms.coding) counts[source]++;
  const total = counts.fetched + counts.verified + counts.self_reported;
  const unavailable =
    platforms.codingUnavailable ||
    githubComponents.some((component) => component.status === "unavailable") ||
    deployment.unavailable;
  return {
    score: total ? (counts.fetched + counts.verified) / total : null,
    status: total
      ? ("observed" as const)
      : unavailable
        ? ("unavailable" as const)
        : ("missing" as const),
    counts,
    verifiedOwnershipPlatforms: platforms.verifiedOwnershipPlatforms,
  };
}

/** Evaluate one run and retain the selected evidence for snapshot provenance. */
export function evaluateRunEvidence(
  role: DeveloperRole,
  evidence: ScoringEvidence,
  version: ScoringVersion = SCORING_VERSION,
) {
  const platforms = preparePlatforms(evidence);
  const catalog = prepareRepositories(evidence, platforms);
  const repositories = repositoryScores(catalog, version);
  const deployment = prepareDeployments(evidence);
  const components = {
    ...repositories,
    codingProfile: scoreCodingProfile(platforms),
    deployedProjects: result(
      deployment.score,
      deployment.observed,
      deployment.score < 50 && deployment.unavailable,
      deployment.score
        ? "A deployment returned a bounded 2xx response."
        : "A deployment probe returned an HTTP failure status.",
    ),
  } satisfies Record<ComponentKey, ComponentScore>;
  return {
    scores: {
      scoringVersion: version,
      components: roleComponents[role].map((key) => ({
        key,
        ...components[key],
      })),
      dataTrust: dataTrust(platforms, repositories, deployment),
    },
    evidence: {
      platforms,
      repositories: catalog.repositories,
      repositoryCoverageIncomplete: catalog.incomplete,
      deployment,
      githubObserved:
        !!platforms.githubMetrics ||
        Object.values(repositories).some(
          (component) => component.status === "observed",
        ),
    },
  };
}

/** Evaluate one candidate run without querying external services or applying role weights. */
export function evaluateComponents(
  role: DeveloperRole,
  evidence: ScoringEvidence,
) {
  return evaluateRunEvidence(role, evidence).scores;
}
