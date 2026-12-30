import { TooltipLabel } from "../../../../components/ui/Tooltip";
import {
  DEVELOPER_ROLE_METADATA,
  type PublicScorecardSchema,
} from "@devrank/contracts";
import type { ReactNode } from "react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "../../../../components/ui";
import { Icon } from "../../../../components/ui/Icon";
import { muted, percent, reportDate, scoreText } from "./score-format";

type Score = Omit<ReturnType<typeof PublicScorecardSchema.parse>, "expiresAt">;

function ScoreRing({ value, compact }: { value: number; compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 72 72"
      className={compact ? "score-ring score-ring-small" : "score-ring"}
      aria-hidden="true"
    >
      <circle
        cx="36"
        cy="36"
        r="29"
        fill="none"
        stroke="var(--color-border-muted)"
        strokeWidth="6"
      />
      <circle
        cx="36"
        cy="36"
        r="29"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${value} 100`}
        transform="rotate(-90 36 36)"
      />
      <path
        d="M25 43v-8m10 8V25m10 18V30"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
    </svg>
  );
}

export function ScoreSummary({
  score,
  readinessDetail,
  trustDetail,
  compact = false,
}: {
  score: Score;
  readinessDetail?: ReactNode;
  trustDetail?: ReactNode;
  compact?: boolean;
}) {
  const { overallScore, readiness, scoredAt, role, dataTrustScore } = score;
  if (compact) {
    return (
      <Card>
        <CardContent className="space-y-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <p className="font-semibold">
              {DEVELOPER_ROLE_METADATA[role].label}
            </p>
            <p className={muted}>
              Assessed <time dateTime={scoredAt}>{reportDate(scoredAt)}</time>
            </p>
          </div>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-accent-subtle p-3">
              <dt className="text-sm font-semibold">Developer Score</dt>
              <dd className="my-2 flex flex-wrap items-center gap-x-2 text-3xl font-semibold tracking-tight text-accent tabular-nums">
                {overallScore === null
                  ? "Unavailable"
                  : scoreText(overallScore)}
                {overallScore !== null && (
                  <>
                    <span className="text-xs font-medium">/ 100</span>
                    <ScoreRing value={overallScore} compact />
                  </>
                )}
              </dd>
              <dd className={`text-xs ${muted}`}>
                {overallScore === null
                  ? "There is no reportable score for this assessment."
                  : "Role-weighted score from coding and project evidence."}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm font-semibold">
                Interview readiness · experimental
              </dt>
              <dd className="my-1.5 text-lg font-semibold">
                {readiness ?? "Unavailable"}
              </dd>
              <dd className={`text-xs ${muted}`}>
                Evidence freshness · {score.freshness ?? "unknown"}
                {score.freshness === "stale" &&
                  ". Review the observation dates."}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm font-semibold">Data Trust</dt>
              <dd className="my-1.5 text-lg font-semibold">
                {dataTrustScore === null
                  ? "Unavailable"
                  : percent(dataTrustScore)}
              </dd>
              <dd className={`text-xs ${muted}`}>
                {dataTrustScore !== null && (
                  <meter
                    className="score-meter mb-2 block h-1.5 w-full"
                    aria-label="Data Trust Score"
                    min={0}
                    max={1}
                    value={dataTrustScore}
                  />
                )}
                {dataTrustScore === null
                  ? "No trust ratio is available."
                  : score.scoringVersion === 3
                    ? "Fetched share of counted observations. Even one source can yield 100%."
                    : "Share of selected observations from fetched data or deployment checks."}
              </dd>
            </div>
          </dl>
          {score.scoringVersion === 3 && (
            <p className="text-xs text-foreground-muted">
              Supported score · formula v3 · rule v{score.scoringRuleVersion}.
              Only verified account observations count. Self-reports and URL
              checks are private.
            </p>
          )}
          {(readinessDetail || trustDetail) && (
            <div className="divide-y divide-line border-t border-line text-sm">
              {readinessDetail && (
                <details className="py-2">
                  <summary className="cursor-pointer font-medium">
                    Readiness explanation
                  </summary>
                  <div className="pt-2">{readinessDetail}</div>
                </details>
              )}
              {trustDetail && (
                <details className="pt-2">
                  <summary className="cursor-pointer font-medium">
                    Observation sources
                  </summary>
                  <div className="pt-2">{trustDetail}</div>
                </details>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Card as="section" className="metric-card metric-primary">
        <CardHeader>
          <h2>
            <Icon name="chart" />{" "}
            <TooltipLabel
              label="Developer Score"
              text="Role-weighted assessment of the available coding and project evidence, on a 100-point scale."
            />
          </h2>
        </CardHeader>
        <div className="metric-body">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="score-value">
                {overallScore === null ? "—" : scoreText(overallScore)}{" "}
                {overallScore !== null && <small>/ 100</small>}
              </p>
              <span className="mr-2 text-xs text-foreground-muted">
                Interview readiness · experimental
              </span>
              <Badge
                variant={
                  readiness === "Ready"
                    ? "success"
                    : readiness === "Needs Growth" ||
                        readiness === "Insufficient Data"
                      ? "warning"
                      : "default"
                }
              >
                {readiness ?? "Readiness unavailable"}
              </Badge>
            </div>
            {overallScore !== null && <ScoreRing value={overallScore} />}
          </div>
          <p className={`text-xs ${muted}`}>
            Evidence freshness · {score.freshness ?? "unknown"} · Role
            suitability · {DEVELOPER_ROLE_METADATA[role].label} ·{" "}
            <time dateTime={scoredAt}>{reportDate(scoredAt)}</time>
          </p>
        </div>
        {readinessDetail && (
          <details className="metric-detail">
            <summary>Readiness explanation</summary>
            {readinessDetail}
          </details>
        )}
      </Card>
      <Card as="section" className="metric-card">
        <CardHeader>
          <h2>
            <Icon name="shield" />{" "}
            <TooltipLabel
              label="Data Trust Score"
              text="Fetched platform observations and deployment checks divided by all selected observations, including self-reported stats."
            />
          </h2>
        </CardHeader>
        <div className="metric-body">
          <div>
            <p className="score-value">
              {dataTrustScore === null ? "—" : percent(dataTrustScore)}
            </p>
          </div>
          {dataTrustScore !== null && (
            <meter
              className="score-meter block h-2 w-full"
              aria-label="Data Trust Score"
              min={0}
              max={1}
              value={dataTrustScore}
            />
          )}
          {!trustDetail && (
            <p className={`text-xs ${muted}`}>
              {dataTrustScore === null
                ? "No trust ratio is available for this snapshot."
                : "Share of selected observations from fetched data or deployment checks."}
            </p>
          )}
        </div>
        {trustDetail && (
          <details className="metric-detail">
            <summary>Observation sources</summary>
            {trustDetail}
          </details>
        )}
      </Card>
    </div>
  );
}
