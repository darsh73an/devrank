import {
  RoleScoringRuleSchema,
  platformCapabilities,
  type CandidateReadiness,
  type ConfidenceLevel,
  type RoleScoringRule,
} from "@devrank/contracts";
import {
  signalWeights,
  type Signal,
} from "../collectors/github/repositorySignals";
import {
  evaluateRunEvidence,
  roleComponents,
  SCORING_VERSION,
  SUPPORTED_SCORING_VERSION,
  type ScoringVersion,
  type ScoringEvidence,
} from "./index";
import { compareText } from "./evidence";
import {
  hasTrivialImplementation,
  qualityUnavailable,
  signalUnavailable,
} from "./repositories";
import {
  buildFeedbackEvidence,
  componentLabels,
  hashScoringData,
} from "./feedback";

export function parseActiveScoringRule(input: unknown): RoleScoringRule {
  const rule = RoleScoringRuleSchema.parse(input);
  const keys: readonly string[] = roleComponents[rule.role];
  if (
    !rule.isActive ||
    Object.keys(rule.weights).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(rule.weights, key)) ||
    rule.minEvidenceRules.requiredComponents.some((key) => !keys.includes(key))
  ) {
    throw new Error(`Invalid active scoring rule for ${rule.role}`);
  }
  return rule;
}

const round = (value: number, precision: number) =>
  Number(value.toFixed(precision));
const knownSignals = (Object.keys(signalWeights) as Signal[]).sort(compareText);

// Production verifies each row's proof binding before entering this pure policy.
// Offline inputs use isVerified as the corresponding normalization attestation.
function supportedInputs(evidence: ScoringEvidence): ScoringEvidence {
  // Only platforms with a supported collector can have an outage.
  const capabilities = platformCapabilities(true);
  const accounts =
    evidence.platformAccounts
      ?.filter(
        (account) =>
          account.candidateProfileId === evidence.candidateProfileId &&
          account.isVerified &&
          capabilities[account.platform].automaticMetrics !== "unavailable",
      )
      .map((account) => ({ ...account, manualStats: null })) ?? [];
  const platforms = new Set(accounts.map((account) => account.platform));
  return {
    candidateProfileId: evidence.candidateProfileId,
    collectionRunId: evidence.collectionRunId,
    platformAccounts: accounts,
    platformSnapshots: evidence.platformSnapshots?.filter(
      (snapshot) =>
        snapshot.collectionMethod === "auto_fetched" &&
        platforms.has(snapshot.platform),
    ),
    repositories: evidence.repositories?.filter((repo) =>
      platforms.has(
        repo.repoUrl.startsWith("https://gitlab.com/") ? "gitlab" : "github",
      ),
    ),
    github: platforms.has("github") ? evidence.github : undefined,
    // Reachability is not evidence of authorship, even on HTTPS.
  };
}

export function assessCandidate(
  input: unknown,
  evidence: ScoringEvidence,
  version: ScoringVersion = SCORING_VERSION,
) {
  const rule = parseActiveScoringRule(input);
  const { role, weights, thresholds, minEvidenceRules: minimums } = rule;
  const supported = version === SUPPORTED_SCORING_VERSION;
  const { scores: evaluated, evidence: selected } = evaluateRunEvidence(
    role,
    supported ? supportedInputs(evidence) : evidence,
    version,
  );
  const { dataTrust, scoringVersion } = evaluated;
  const {
    platforms,
    githubObserved,
    repositoryCoverageIncomplete,
    deployment,
  } = selected;
  const repositories = [...selected.repositories].sort((a, b) =>
    compareText(a.treeKey, b.treeKey),
  );
  const deployments = [...deployment.attempts].sort((a, b) =>
    compareText(a.endpoint, b.endpoint),
  );
  const observedPlatforms = platforms.coding.map(({ platform }) => platform);
  const observed: (typeof minimums.requiredPlatforms)[number][] = [
    ...observedPlatforms,
  ];
  if (platforms.gitlabMetrics) observed.unshift("gitlab");
  if (platforms.githubMetrics || (githubObserved && !platforms.gitlabMetrics))
    observed.unshift("github");
  // Both hosts satisfy one repository baseline. Mirrors cannot add a platform.
  const bothHosts = observed.includes("github") && observed.includes("gitlab");
  const missingPlatforms = [...new Set(minimums.requiredPlatforms)]
    .filter(
      (platform) =>
        !observed.includes(platform) &&
        !(platform === "github" && observed.includes("gitlab")),
    )
    .sort(compareText);
  const platformShortfall = Math.max(
    0,
    minimums.minPlatforms - observed.length + Number(bothHosts),
  );
  const repositoryShortfall = Math.max(
    0,
    minimums.minRepositories -
      repositories.filter(
        (repo) => version === 1 || !hasTrivialImplementation(repo),
      ).length,
  );
  const required = new Set(minimums.requiredComponents);
  const components = evaluated.components.filter(
    ({ key }) => !supported || key !== "deployedProjects" || required.has(key),
  );
  const budget = components.reduce((sum, { key }) => sum + weights[key], 0);
  const observedWeight = components.reduce(
    (sum, { key, status }) => sum + (status === "observed" ? weights[key] : 0),
    0,
  );
  const missingRequiredComponents = components
    .filter(({ key, status }) => status !== "observed" && required.has(key))
    .map(({ key }) => key);
  const requiredWeight = missingRequiredComponents.reduce(
    (sum, key) => sum + weights[key],
    0,
  );
  // Normalize accepted rounding drift while reserving the configured weight for each missing required component.
  const observedBudget = Math.max(0, 1 - requiredWeight);
  const isInsufficientData =
    missingPlatforms.length > 0 ||
    platformShortfall > 0 ||
    repositoryShortfall > 0 ||
    observedWeight === 0 ||
    (!!platforms.gitlabMetrics &&
      components.some(
        (component) =>
          component.key === "githubActivity" &&
          component.status === "unavailable" &&
          weights[component.key] > 0,
      )) ||
    (supported &&
      (missingRequiredComponents.length > 0 ||
        components.some(
          ({ key, status }) => status === "unavailable" && weights[key] > 0,
        )));
  let points = 0;
  const componentBreakdown = components.map(({ key, score, notes }) => {
    const isRequired = required.has(key);
    const isAvailable = score !== null;
    const weight = weights[key];
    // V3 reserves every in-scope share, including absent optional coding.
    const effectiveWeight = supported
      ? budget
        ? weight / budget
        : 0
      : !isAvailable
        ? isRequired
          ? weight
          : 0
        : observedWeight > 0
          ? (weight / observedWeight) * observedBudget
          : 0;
    const weighted = (score ?? 0) * effectiveWeight;
    points += weighted;
    return {
      key,
      label: componentLabels[key],
      rawScore: score ?? 0,
      weight,
      effectiveWeight: round(effectiveWeight, 6),
      weightedScore: round(weighted, 2),
      isRequired,
      isAvailable,
      notes,
    };
  });

  const overallScore = isInsufficientData ? 0 : round(Math.min(100, points), 2);
  const readiness: CandidateReadiness = isInsufficientData
    ? "Insufficient Data"
    : overallScore >= thresholds.ready && missingRequiredComponents.length === 0
      ? "Ready"
      : overallScore >= thresholds.trainable
        ? "Trainable"
        : "Needs Growth";
  const confidenceLevel: ConfidenceLevel = isInsufficientData
    ? "insufficient"
    : dataTrust.score === null
      ? "low"
      : dataTrust.score >= thresholds.highConfidenceTrust
        ? "high"
        : dataTrust.score >= thresholds.mediumConfidenceTrust
          ? "medium"
          : "low";

  const feedbackEvidence = buildFeedbackEvidence({
    role,
    readiness,
    overallScore: isInsufficientData ? null : overallScore,
    confidenceLevel,
    scoringVersion,
    scoringRuleVersion: rule.version,
    readyThreshold: thresholds.ready,
    dataTrust,
    missingPlatforms,
    platformShortfall,
    repositoryShortfall,
    observedPlatforms: observed,
    components: components.map(
      ({ key, status, score, isLowerBound }, index) => ({
        key,
        status,
        rawScore: score,
        isLowerBound,
        effectiveWeight: componentBreakdown[index].effectiveWeight,
        isRequired: required.has(key),
      }),
    ),
    coding: platforms.coding.map(({ platform, source, metrics }) => ({
      platform,
      source,
      ...metrics,
    })),
    repositories: repositories.map((repo) => ({
      qualityScore: repo.qualityScore,
      commitCount: repo.commitCount,
      commitCountIsLowerBound: repo.commitCountIsLowerBound,
      qualityScoreIsLowerBound: qualityUnavailable(repo),
      signals: knownSignals.filter((signal) =>
        repo.detectedSignals.signals.includes(signal),
      ),
      unavailableSignals: knownSignals.filter((signal) =>
        signalUnavailable(repo, signal),
      ),
    })),
    repositoryCoverageIncomplete,
    deployments,
    deploymentCoverageIncomplete: deployment.unavailable,
  });
  const scoringRuleHash = hashScoringData({
    weights,
    thresholds,
    minEvidenceRules: {
      ...minimums,
      requiredPlatforms: [...new Set(minimums.requiredPlatforms)].sort(
        compareText,
      ),
      requiredComponents: [...required].sort(compareText),
    },
  });
  const feedbackKey = hashScoringData({
    candidateProfileId: evidence.candidateProfileId,
    scoringRuleHash,
    evidence: feedbackEvidence,
    repositoryObservations: repositories.map(({ treeKey, lastCommitAt }) => ({
      treeKey,
      lastCommitAt,
    })),
    deploymentEndpoints: deployments.map(({ endpoint }) => endpoint),
  });

  return {
    role,
    overallScore,
    confidenceLevel,
    dataTrustScore: dataTrust.score ?? 0,
    isInsufficientData,
    componentBreakdown,
    evidenceSummary: {
      readiness,
      scoringVersion,
      scoringRuleVersion: rule.version,
      scoringRuleId: rule.id,
      scoringRuleHash,
      readinessThresholds: {
        ready: thresholds.ready,
        trainable: thresholds.trainable,
      },
      platformsLinked: platforms.platformsLinked,
      verifiedPlatforms: dataTrust.verifiedOwnershipPlatforms.length,
      repositoriesAnalyzed: repositories.length,
      deploymentsVerified: deployments.filter(
        ({ outcome }) => outcome === "reachable",
      ).length,
      missingRequiredComponents,
      provenance: {
        ...(platforms.gitlabSnapshot
          ? { gitlabSnapshotId: platforms.gitlabSnapshot.id }
          : {}),
        githubSnapshotId: platforms.githubSnapshot?.id ?? null,
        coding: platforms.coding.map(
          ({ platform, source, snapshotId, accountId }) => ({
            platform,
            source,
            snapshotId: snapshotId ?? null,
            accountId: accountId ?? null,
          }),
        ),
        repositoryEvidenceIds: repositories.flatMap(({ evidenceId }) =>
          evidenceId ? [evidenceId] : [],
        ),
        deploymentVerificationIds: deployments.map(({ id }) => id),
      },
      feedbackEvidence,
      feedbackKey,
    },
  };
}
