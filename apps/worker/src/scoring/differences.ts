import { CandidateScoreSchema, type CandidateScore } from "@devrank/contracts";
import { compareText } from "./evidence";

const delta = (current: number, prior: number, precision: number) =>
  Number((current - prior).toFixed(precision)) || 0;

export type CandidateScoreDifference = {
  priorScoreId: string;
  currentScoreId: string;
  overallScoreDelta: number;
  dataTrustScoreDelta: number;
  components: {
    key: string;
    previousAvailable: boolean;
    currentAvailable: boolean;
    rawScoreDelta: number | null;
    weightedScoreDelta: number | null;
    effectiveWeightDelta: number;
  }[];
};

/** Compare newer and older snapshots of the same candidate, role and scoring configuration. */
export function compareCandidateScores(
  current: CandidateScore,
  prior: CandidateScore | null | undefined,
): CandidateScoreDifference | null {
  if (
    !prior ||
    !CandidateScoreSchema.safeParse(prior).success ||
    !CandidateScoreSchema.safeParse(current).success ||
    current.candidateProfileId !== prior.candidateProfileId ||
    current.role !== prior.role ||
    current.collectionRunId === prior.collectionRunId ||
    current.id === prior.id ||
    current.isInsufficientData ||
    prior.isInsufficientData ||
    Date.parse(current.scoredAt) <= Date.parse(prior.scoredAt) ||
    current.evidenceSummary.scoringVersion !==
      prior.evidenceSummary.scoringVersion ||
    current.evidenceSummary.scoringRuleVersion !==
      prior.evidenceSummary.scoringRuleVersion ||
    current.evidenceSummary.scoringRuleHash !==
      prior.evidenceSummary.scoringRuleHash
  )
    return null;

  const previous = new Map(
    prior.componentBreakdown.map((component) => [component.key, component]),
  );
  const next = new Map(
    current.componentBreakdown.map((component) => [component.key, component]),
  );
  if (
    !next.size ||
    previous.size !== next.size ||
    previous.size !== prior.componentBreakdown.length ||
    next.size !== current.componentBreakdown.length
  )
    return null;

  const components: CandidateScoreDifference["components"] = [];
  for (const [key, after] of [...next].sort(([a], [b]) => compareText(a, b))) {
    const before = previous.get(key);
    if (
      !before ||
      before.weight !== after.weight ||
      before.isRequired !== after.isRequired
    )
      return null;
    const comparable = after.isAvailable && before.isAvailable;
    components.push({
      key,
      previousAvailable: before.isAvailable,
      currentAvailable: after.isAvailable,
      rawScoreDelta: comparable
        ? delta(after.rawScore, before.rawScore, 2)
        : null,
      weightedScoreDelta: comparable
        ? delta(after.weightedScore, before.weightedScore, 2)
        : null,
      effectiveWeightDelta: delta(
        after.effectiveWeight,
        before.effectiveWeight,
        6,
      ),
    });
  }

  return {
    priorScoreId: prior.id,
    currentScoreId: current.id,
    overallScoreDelta: delta(current.overallScore, prior.overallScore, 2),
    dataTrustScoreDelta: delta(current.dataTrustScore, prior.dataTrustScore, 6),
    components,
  };
}
