import type {
  EvidenceStaleWarning,
  EvidenceTrust,
  Platform,
} from "@devrank/contracts";

const dayMs = 86_400_000;

// Profile activity and cumulative practice totals are useful on a monthly
// cadence. Contest ratings can move several times in that same interval.
export const platformFreshnessDays: Partial<Record<Platform, number>> = {
  github: 30,
  codeforces: 14,
  leetcode: 30,
};

// Pinned code remains inspectable over longer periods. Endpoint reachability
// can change with a single release or hosting change.
export const repositoryFreshnessDays = 90;
export const deploymentFreshnessDays = 7;

export function presentFreshness(
  observedAt: Date | null | undefined,
  policy: EvidenceStaleWarning | undefined,
  now: number,
): Pick<EvidenceTrust, "freshness" | "staleWarning"> {
  const observed = observedAt?.getTime();
  if (
    !policy ||
    observed === undefined ||
    !Number.isFinite(observed) ||
    !Number.isFinite(now) ||
    observed > now
  ) {
    return { freshness: null };
  }
  return now - observed > policy.thresholdDays * dayMs
    ? { freshness: "stale", staleWarning: policy }
    : { freshness: "fresh" };
}

export function observationTimestamp(date: Date | null | undefined) {
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
