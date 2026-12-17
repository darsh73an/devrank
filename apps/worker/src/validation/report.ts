import {
  CandidateReadinessSchema,
  DeveloperRoleSchema,
  type CandidateReadiness,
  type RoleScoringRule,
} from "@devrank/contracts";
import type { ScoringVersion } from "../scoring";
import { assessCandidate, parseActiveScoringRule } from "../scoring/assessment";
import { hashScoringData } from "../scoring/feedback";
import { readinessMetrics, scoreMetrics, type ScorePair } from "./metrics";
import type { HumanReference, ReviewedDataset } from "./reviewed";
import { createSyntheticBenchmark, type BenchmarkCase } from "./synthetic";

const policies = [1, 2, 3] as const satisfies readonly ScoringVersion[];
const sensitivityThreshold = 5;
const minimumHumanSamples = 5;
type Assessment = ReturnType<typeof assessCandidate>;
type Comparison = {
  role: BenchmarkCase["role"];
  scoreDelta: number | null;
  trustDelta: number | null;
  before: CandidateReadiness;
  after: CandidateReadiness;
  components: { key: string; delta: number }[];
};

function comparison(
  role: Comparison["role"],
  before: Assessment,
  after: Assessment,
): Comparison {
  const beforeTrust = before.evidenceSummary.feedbackEvidence.dataTrust.score;
  const afterTrust = after.evidenceSummary.feedbackEvidence.dataTrust.score;
  return {
    role,
    trustDelta:
      beforeTrust === null || afterTrust === null
        ? null
        : Number((afterTrust - beforeTrust).toFixed(6)),
    scoreDelta:
      before.isInsufficientData || after.isInsufficientData
        ? null
        : Number((after.overallScore - before.overallScore).toFixed(2)),
    before: before.evidenceSummary.readiness,
    after: after.evidenceSummary.readiness,
    components: before.componentBreakdown.flatMap((item) => {
      const next = after.componentBreakdown.find(({ key }) => key === item.key);
      return item.isAvailable &&
        next?.isAvailable &&
        item.rawScore !== next.rawScore
        ? [
            {
              key: item.key,
              delta: Number((next.rawScore - item.rawScore).toFixed(2)),
            },
          ]
        : [];
    }),
  };
}

function summarizeComparisons(
  rows: readonly Comparison[],
  minimumScoredPairs = 1,
) {
  const ranked = rows
    .filter(
      (row): row is Comparison & { scoreDelta: number } =>
        row.scoreDelta !== null,
    )
    .sort((a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta));
  const largest = ranked[0];
  const trustChanges = rows.flatMap(({ trustDelta }) =>
    trustDelta === null ? [] : [Math.abs(trustDelta)],
  );
  const changed = rows.filter(({ before, after }) => before !== after);
  const transitions = CandidateReadinessSchema.options.flatMap((before) =>
    CandidateReadinessSchema.options.flatMap((after) => {
      const n = changed.filter(
        (row) => row.before === before && row.after === after,
      ).length;
      return n ? [{ before, after, n }] : [];
    }),
  );
  return {
    n: rows.length,
    scoredPairs: ranked.length,
    trustPairs: trustChanges.length,
    maxAbsoluteTrustDelta:
      trustChanges.length >= minimumScoredPairs
        ? trustChanges.reduce((max, delta) => Math.max(max, delta), 0)
        : null,
    lostCoverage: changed.filter(({ after }) => after === "Insufficient Data")
      .length,
    gainedCoverage: changed.filter(
      ({ before }) => before === "Insufficient Data",
    ).length,
    readinessChanges: changed.length,
    transitions: rows.length >= minimumScoredPairs ? transitions : null,
    scores:
      ranked.length >= minimumScoredPairs
        ? {
            changed: ranked.filter(({ scoreDelta }) => scoreDelta !== 0).length,
            meanAbsoluteDelta:
              ranked.reduce((sum, row) => sum + Math.abs(row.scoreDelta), 0) /
              ranked.length,
            maxAbsoluteDelta: Math.abs(largest.scoreDelta),
            atLeastFivePoints: ranked.filter(
              ({ scoreDelta }) => Math.abs(scoreDelta) >= sensitivityThreshold,
            ).length,
          }
        : null,
    // Synthetic reports can point to the individual role and its changed components.
    largestSyntheticChange:
      minimumScoredPairs === 1 && largest?.scoreDelta ? largest : null,
  };
}

type SyntheticDataset = Awaited<ReturnType<typeof createSyntheticBenchmark>>;
type ValidationDataset =
  ReviewedDataset | (SyntheticDataset & { rules: RoleScoringRule[] });

export function buildValidationReport(dataset: ValidationDataset) {
  const synthetic = dataset.kind === "synthetic";
  const references = new Map<string, HumanReference>(
    synthetic ? [] : dataset.references.map((row) => [row.caseId, row]),
  );
  const rules = new Map(
    dataset.rules.map((rule) => [rule.role, parseActiveScoringRule(rule)]),
  );
  const evaluations = new Map<BenchmarkCase, Map<ScoringVersion, Assessment>>();
  function assess(row: BenchmarkCase, version: ScoringVersion) {
    let versions = evaluations.get(row);
    if (!versions) {
      versions = new Map();
      evaluations.set(row, versions);
    }
    const scored =
      versions.get(version) ??
      assessCandidate(rules.get(row.role), row.evidence, version);
    versions.set(version, scored);
    return scored;
  }

  const roles = DeveloperRoleSchema.options.flatMap((role) => {
    const rows = dataset.cases.filter((row) => row.role === role);
    const rule = rules.get(role);
    if (!rows.length || !rule) return [];
    const referenceCounts = {
      score: rows.filter(({ id }) => references.get(id)?.score !== undefined)
        .length,
      readiness: rows.filter(
        ({ id }) => references.get(id)?.readiness !== undefined,
      ).length,
    };
    return [
      {
        role,
        n: rows.length,
        ruleVersion: rule.version,
        ruleHash: assess(rows[0], 1).evidenceSummary.scoringRuleHash,
        references: referenceCounts,
        policies: policies.map((version) => {
          const scorePairs: ScorePair[] = [];
          const commonScorePairs: ScorePair[] = [];
          const readinessPairs: Parameters<
            typeof readinessMetrics
          >[0][number][] = [];
          let abstained = 0;
          for (const row of rows) {
            const prediction = assess(row, version);
            const reference = references.get(row.id);
            if (prediction.isInsufficientData) abstained++;
            if (
              reference?.score !== undefined &&
              !prediction.isInsufficientData
            ) {
              const pair = {
                reference: reference.score,
                predicted: prediction.overallScore,
              };
              scorePairs.push(pair);
              if (
                policies.every(
                  (other) => !assess(row, other).isInsufficientData,
                )
              )
                commonScorePairs.push(pair);
            }
            if (reference?.readiness !== undefined)
              readinessPairs.push({
                reference: reference.readiness,
                predicted: prediction.evidenceSummary.readiness,
              });
          }
          return {
            version,
            scored: rows.length - abstained,
            abstained,
            scorePairs: scorePairs.length,
            commonScorePairs: commonScorePairs.length,
            scoreMetrics:
              scorePairs.length < minimumHumanSamples
                ? null
                : scoreMetrics(scorePairs),
            commonScoreMetrics:
              commonScorePairs.length < minimumHumanSamples
                ? null
                : scoreMetrics(commonScorePairs),
            readinessMetrics:
              readinessPairs.length < minimumHumanSamples
                ? null
                : readinessMetrics(readinessPairs),
          };
        }),
        ...(synthetic && {
          variants: policies.map((version) => {
            const variants = dataset.pairs.filter(
              ({ variant }) => variant.role === role,
            );
            const abstained = variants.filter(
              ({ variant }) => assess(variant, version).isInsufficientData,
            ).length;
            return {
              version,
              n: variants.length,
              scored: variants.length - abstained,
              abstained,
            };
          }),
          baselineResults: rows.map((row) => ({
            caseId: row.id,
            policies: policies.map((version) => {
              const {
                evidenceSummary: { feedbackEvidence },
              } = assess(row, version);
              return {
                version,
                score: feedbackEvidence.overallScore,
                readiness: feedbackEvidence.readiness,
                dataTrust: feedbackEvidence.dataTrust.score,
              };
            }),
          })),
        }),
        supportedVersusV2: summarizeComparisons(
          rows.map((row) => comparison(role, assess(row, 2), assess(row, 3))),
          synthetic ? 1 : minimumHumanSamples,
        ),
        comparison: summarizeComparisons(
          rows.map((row) => comparison(role, assess(row, 1), assess(row, 2))),
          synthetic ? 1 : minimumHumanSamples,
        ),
      },
    ];
  });

  const pairedScenarios = synthetic
    ? [...new Set(dataset.pairs.map(({ scenario }) => scenario))].map(
        (scenario) => {
          const pairs = dataset.pairs.filter(
            (row) => row.scenario === scenario,
          );
          const { category, change } = pairs[0];
          return {
            category,
            scenario,
            change,
            supportedVersusV2: summarizeComparisons(
              pairs.map(({ variant }) =>
                comparison(
                  variant.role,
                  assess(variant, 2),
                  assess(variant, 3),
                ),
              ),
            ),
            matched: pairs.map(({ baseline, variant }) => ({
              role: variant.role,
              policies: policies.map((version) => {
                const result = (row: BenchmarkCase) => {
                  const { overallScore, readiness } = assess(row, version)
                    .evidenceSummary.feedbackEvidence;
                  return { score: overallScore, readiness };
                };
                return {
                  version,
                  baseline: result(baseline),
                  variant: result(variant),
                };
              }),
            })),
            variantPolicyComparison: summarizeComparisons(
              pairs.map(({ variant }) =>
                comparison(
                  variant.role,
                  assess(variant, 1),
                  assess(variant, 2),
                ),
              ),
            ),
            policies: policies.map((version) => ({
              version,
              ...summarizeComparisons(
                pairs.map(({ baseline, variant }) =>
                  comparison(
                    baseline.role,
                    assess(baseline, version),
                    assess(variant, version),
                  ),
                ),
              ),
            })),
          };
        },
      )
    : [];

  return {
    reportSchemaVersion: 2,
    methodologyVersion: "devrank-validation-v2",
    dataset: {
      id: dataset.datasetId,
      schemaVersion: dataset.schemaVersion,
      kind: dataset.kind,
      inputHash: hashScoringData(dataset),
      rubricVersion: synthetic ? null : dataset.rubricVersion,
      baseCases: dataset.cases.length,
      pairedScenarios: pairedScenarios.length,
      pairedComparisons: synthetic ? dataset.pairs.length : 0,
      humanReferences: references.size,
    },
    methodology: {
      scoringVersions: policies,
      policyComparison:
        "Identical normalized inputs and rules. V1 precedes B3, V2 is private exploratory, V3 limits support to attributed observations. Comparison fields contrast V1 with V2 unless labeled supportedVersusV2.",
      readiness:
        "Reference rows, predicted columns. Insufficient Data is a prediction abstention and counts against recall for the true class. Macro F1 averages classes with defined F1.",
      numeric:
        "MAE and RMSE use scored pairs on the 0–100 scale. Common score metrics restrict all policies to the same scored rows. Spearman uses average ranks and requires at least three nonconstant pairs.",
      minimumHumanSamples,
      sensitivityThreshold,
      sensitivity:
        "Five absolute score points flags review. Readiness and coverage changes are reported independently; the threshold is descriptive.",
    },
    limitations: synthetic
      ? [
          "Synthetic evidence scenarios have no human reference labels and establish neither accuracy nor fairness in real candidates.",
          "Matched cases isolate specified evidence changes. Normalized counterfactuals and the repository size fixture do not reproduce every collector, role or access pattern.",
        ]
      : [
          "Offline inputs rely on the operator's consent attestation, independent reviews and evidence normalization.",
          "Small cohorts are suppressed for metrics. Results describe this sample and do not establish fairness or generalization.",
          "Score errors are conditional on scoring coverage; policy abstentions can select different populations.",
        ],
    roles,
    pairedScenarios,
  };
}
