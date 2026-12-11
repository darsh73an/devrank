import {
  CandidateReadinessSchema,
  type CandidateReadiness,
} from "@devrank/contracts";

export const referenceReadiness = [
  "Ready",
  "Trainable",
  "Needs Growth",
] as const;
export type ReferenceReadiness = (typeof referenceReadiness)[number];

function averageRanks(values: readonly number[]) {
  const ordered = values
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value);
  const ranks = values.map(() => 0);
  for (let start = 0; start < ordered.length;) {
    let end = start + 1;
    while (ordered[end]?.value === ordered[start].value) end++;
    for (const { index } of ordered.slice(start, end))
      ranks[index] = (start + 1 + end) / 2;
    start = end;
  }
  return ranks;
}

function spearman(pairs: readonly ScorePair[]) {
  if (pairs.length < 3) return null;
  const predicted = averageRanks(pairs.map(({ predicted }) => predicted));
  const reference = averageRanks(pairs.map(({ reference }) => reference));
  const mean = (pairs.length + 1) / 2;
  let covariance = 0;
  let predictedVariance = 0;
  let referenceVariance = 0;
  for (const [index, rank] of predicted.entries()) {
    const x = rank - mean;
    const y = reference[index] - mean;
    covariance += x * y;
    predictedVariance += x * x;
    referenceVariance += y * y;
  }
  const denominator = Math.sqrt(predictedVariance * referenceVariance);
  return denominator
    ? Math.max(-1, Math.min(1, covariance / denominator))
    : null;
}

export type ScorePair = { predicted: number; reference: number };
export function scoreMetrics(pairs: readonly ScorePair[]) {
  const n = pairs.length;
  if (!n) return { n, mae: null, rmse: null, spearman: null };
  let absolute = 0;
  let squared = 0;
  for (const { predicted, reference } of pairs) {
    const difference = predicted - reference;
    absolute += Math.abs(difference);
    squared += difference ** 2;
  }
  return {
    n,
    mae: absolute / n,
    rmse: Math.sqrt(squared / n),
    spearman: spearman(pairs),
  };
}

export function readinessMetrics(
  pairs: readonly {
    reference: ReferenceReadiness;
    predicted: CandidateReadiness;
  }[],
) {
  const referenceClasses = referenceReadiness;
  const predictedClasses = CandidateReadinessSchema.options;
  const matrix = referenceClasses.map((actual) =>
    predictedClasses.map(
      (prediction) =>
        pairs.filter(
          ({ reference, predicted }) =>
            reference === actual && predicted === prediction,
        ).length,
    ),
  );
  const abstained = matrix.reduce((total, row) => total + row[3], 0);
  const perClass = referenceClasses.map((label, index) => {
    const tp = matrix[index][index];
    const support = matrix[index].reduce((sum, count) => sum + count, 0);
    const predicted = matrix.reduce((sum, row) => sum + row[index], 0);
    return {
      label,
      support,
      predicted,
      precision: predicted ? tp / predicted : null,
      recall: support ? tp / support : null,
      f1: support + predicted ? (2 * tp) / (support + predicted) : null,
    };
  });
  const f1 = perClass.flatMap(({ f1 }) => (f1 === null ? [] : [f1]));
  return {
    n: pairs.length,
    abstained,
    referenceClasses,
    predictedClasses,
    matrix,
    perClass,
    macroF1: f1.length
      ? f1.reduce((sum, value) => sum + value, 0) / f1.length
      : null,
  };
}
