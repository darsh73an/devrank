import Link from "next/link";
import { DEVELOPER_ROLE_METADATA } from "@devrank/contracts";
import { Badge, Card, CardContent } from "../../../../components/ui";
import type { Report } from "./data";
import {
  dashboardUrl,
  linkStyle,
  muted,
  reportDate,
  scoreText,
  signed,
} from "./score-format";

type HistoryItem = Report["history"][number];

function ScoreTrend({
  history,
  selectedId,
}: {
  history: HistoryItem[];
  selectedId: string;
}) {
  const points = history
    .flatMap(({ id, overallScore, scoredAt, comparison }) =>
      overallScore !== null &&
      (id === selectedId || comparison?.status === "comparable")
        ? [{ id, overallScore, scoredAt }]
        : [],
    )
    .reverse();
  if (points.length < 2) return null;

  return (
    <figure className="space-y-2 rounded-lg border border-line bg-canvas px-3 py-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
        <span className="font-semibold">Compatible score trend</span>
        <span className={muted}>Oldest to newest</span>
      </figcaption>
      <div className="flex items-stretch gap-2">
        <div
          aria-hidden="true"
          className={`flex flex-col justify-between text-[10px] tabular-nums ${muted}`}
        >
          <span>100</span>
          <span className="self-end">0</span>
        </div>
        <ol
          aria-label="Developer Scores from oldest to newest"
          className="score-chart flex h-24 flex-1 items-end gap-1 border-y border-line"
        >
          {points.map(({ id, overallScore, scoredAt }) => (
            <li
              key={id}
              className="flex h-full min-w-0 flex-1 items-end justify-center"
              title={`${reportDate(scoredAt)} · ${scoreText(overallScore)} / 100`}
            >
              <span className="sr-only">
                {reportDate(scoredAt)} · {scoreText(overallScore)} / 100
              </span>
              <span
                aria-hidden="true"
                className={`block min-h-px w-full max-w-12 rounded-t-md bg-accent ${id === selectedId ? "" : "opacity-60"}`}
                style={{ height: `${overallScore}%` }}
              />
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}

const comparisonLabels = {
  insufficient_data: null,
  selected_insufficient_data: "Selected assessment has insufficient data",
  unknown_configuration: "Incompatible · scoring metadata unavailable",
  incompatible: "Incompatible with selected assessment",
} as const;

export function EvaluationHistory({
  history,
  score,
}: {
  history: Report["history"];
  score: NonNullable<Report["latestScore"]>;
}) {
  const componentLabels = new Map(
    score.componentBreakdown.map(({ key, label }) => [key, label]),
  );
  return (
    <Card as="section">
      <CardContent className="space-y-2 px-4 py-3">
        <h2 className="text-sm font-semibold">
          Evaluation history · {DEVELOPER_ROLE_METADATA[score.role].shortLabel}
        </h2>
        <ScoreTrend history={history} selectedId={score.id} />
        {history.length <= 1 && (
          <p className={`text-sm ${muted}`}>
            No earlier evaluations for this role.
          </p>
        )}
        <ul className="divide-y divide-line">
          {history.map(
            ({ id, role, scoredAt, overallScore, readiness, comparison }) => {
              const selected = id === score.id;
              const difference =
                comparison?.status === "comparable"
                  ? comparison.difference
                  : null;
              const label =
                comparison &&
                comparison.status !== "comparable" &&
                comparison.status !== "selected"
                  ? comparisonLabels[comparison.status]
                  : null;
              return (
                <li key={id} className="space-y-1.5 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={dashboardUrl(role, id)}
                        aria-current={selected ? "page" : undefined}
                        className={linkStyle}
                      >
                        <time dateTime={scoredAt}>{reportDate(scoredAt)}</time>
                      </Link>
                      {selected && <Badge>Selected</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold tabular-nums">
                        {overallScore === null
                          ? "Score withheld"
                          : `${scoreText(overallScore)} / 100`}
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
                  </div>
                  {label && <p className={`text-xs ${muted}`}>{label}</p>}
                  {difference && (
                    <details className="text-xs">
                      <summary className="w-fit cursor-pointer font-medium text-accent hover:text-accent-hover">
                        Change to selected ·{" "}
                        {signed(difference.overallScoreDelta)} points
                        <span className={`font-normal ${muted}`}>
                          {" "}
                          · Component changes
                        </span>
                      </summary>
                      <ul className="mt-1.5 divide-y divide-line rounded-md border border-line px-2.5">
                        {difference.components.map((component) => (
                          <li
                            key={component.key}
                            className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1.5"
                          >
                            <span className="font-medium">
                              {componentLabels.get(component.key) ??
                                component.key}
                            </span>
                            <span className={`tabular-nums ${muted}`}>
                              {component.rawScoreDelta !== null &&
                              component.weightedScoreDelta !== null
                                ? `${signed(component.rawScoreDelta)} raw points · ${signed(component.weightedScoreDelta)} weighted points`
                                : component.currentAvailable
                                  ? "Evidence became available"
                                  : component.previousAvailable
                                    ? "Evidence became unavailable"
                                    : "Evidence unavailable in both evaluations"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            },
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
