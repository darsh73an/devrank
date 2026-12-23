import type { Report } from "./data";
import { linkStyle, muted, scoreText } from "./score-format";

type ReportScore = NonNullable<Report["latestScore"]>;

export const componentDescriptions = new Map([
  [
    "codingProfile",
    "Uses the strongest coding profile based on weighted solves, contest participation, and eligible ratings.",
  ],
  [
    "projectDepth",
    "Uses the strongest qualifying repository’s implementation and quality signals.",
  ],
  [
    "githubActivity",
    "Uses candidate-authored default-branch commits and their recency on the strongest qualifying repository.",
  ],
  [
    "frameworkRepos",
    "Uses the quality of the strongest qualifying repository with a detected frontend framework.",
  ],
  [
    "apiProjects",
    "Uses the quality of the strongest qualifying repository with scanned API routes.",
  ],
  [
    "databaseEvidence",
    "Uses schema and migration signals, scaled by the quality of the strongest database repository.",
  ],
  [
    "testingAndDocker",
    "Uses the strongest repository’s test, CI, and container signals.",
  ],
  [
    "deployedProjects",
    "Uses the best deployment check. Reachable HTTPS earns 50 raw points, reachable HTTP earns 40, and an observed HTTP failure earns zero.",
  ],
]);

export function explainReadiness(
  score: ReportScore,
  evidence: Report["evidence"],
) {
  const { readiness, overallScore, componentBreakdown, explanation } = score;
  const ready = explanation?.readyThreshold;
  const trainable = explanation?.trainableThreshold;
  const missingRequired =
    evidence.missingRequiredComponents.length > 0 ||
    componentBreakdown.some(
      ({ isRequired, status }) => isRequired && status !== "observed",
    );
  const hasMinimumGap =
    evidence.missingPlatforms.length > 0 ||
    !!evidence.platformShortfall ||
    !!evidence.repositoryShortfall;

  let reason: string;
  switch (readiness) {
    case "Insufficient Data":
      reason = hasMinimumGap
        ? "This assessment fell short of the role’s platform or repository requirements."
        : componentBreakdown.length > 0 &&
            !componentBreakdown.some(
              ({ status, weight }) => status === "observed" && weight > 0,
            )
          ? "No component with a positive role weight had observed evidence."
          : "This snapshot does not record which scoring prerequisite failed.";
      break;
    case "Ready":
      reason = `The score met the ${ready === undefined ? "role’s Ready cutoff" : `Ready cutoff of ${ready}`} and all required components had observed evidence.`;
      break;
    case "Trainable": {
      const lower =
        trainable === undefined
          ? "The score qualified for Trainable."
          : `The score met the Trainable cutoff of ${trainable}.`;
      const belowReady =
        ready !== undefined && overallScore !== null && overallScore < ready;
      reason = [
        lower,
        belowReady && `It was below the Ready cutoff of ${ready}.`,
        missingRequired && "Required evidence gaps blocked Ready.",
        !belowReady &&
          !missingRequired &&
          ready === undefined &&
          "Ready requires meeting the role’s Ready cutoff and observed evidence for all required components.",
      ]
        .filter(Boolean)
        .join(" ");
      break;
    }
    case "Needs Growth":
      reason = `The score was below the ${trainable === undefined ? "role’s Trainable cutoff" : `Trainable cutoff of ${trainable}`}.`;
      break;
    default:
      reason = "This snapshot does not record a readiness classification.";
  }
  return { reason, hasEvidenceGaps: hasMinimumGap || missingRequired };
}

export function ReadinessExplanation({
  reason,
  hasEvidenceGaps,
}: ReturnType<typeof explainReadiness>) {
  return (
    <p className={`text-xs ${muted}`}>
      {reason}{" "}
      {hasEvidenceGaps && (
        <a href="#evidence-coverage" className={linkStyle}>
          View evidence gaps
        </a>
      )}
    </p>
  );
}

export function TrustExplanation({ score }: { score: ReportScore }) {
  const counts = score.explanation?.trustCounts;
  const trusted = (counts?.fetched ?? 0) + (counts?.verified ?? 0);
  const total = trusted + (counts?.self_reported ?? 0);
  return (
    <div className={`space-y-1 text-xs ${muted}`}>
      <p>
        {score.dataTrustScore === null
          ? counts && total === 0
            ? "No trust ratio is available because no source observations counted."
            : "No trust ratio is available for this snapshot."
          : counts && total > 0
            ? `${scoreText(trusted)} of ${scoreText(total)} counted source observations came from fetched data or a completed deployment check (${counts.fetched} fetched, ${counts.verified} deployment, ${counts.self_reported} self-reported).`
            : "Share of counted source observations from fetched data or a completed deployment check. Source counts are unavailable for this snapshot."}
      </p>
      <p>
        Each observed coding platform counts once. GitHub and GitLab repository
        evidence together and deployment checks each count at most once. An HTTP
        failure can count as a deployment observation. Skill, evidence
        completeness, and freshness are outside this ratio.
      </p>
      <a href="#evidence-coverage" className={linkStyle}>
        View provenance and freshness
      </a>
    </div>
  );
}
