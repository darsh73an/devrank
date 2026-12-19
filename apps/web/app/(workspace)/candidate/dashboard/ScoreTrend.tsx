"use client";

import Link from "next/link";
import { Tooltip } from "../../../../components/ui/Tooltip";
import type { Report } from "./data";
import { dashboardUrl, muted, reportDate, scoreText } from "./score-format";

type HistoryItem = Report["history"][number];

export function ScoreTrend({
  history,
  selectedId,
}: {
  history: HistoryItem[];
  selectedId: string;
}) {
  const points = history
    .flatMap(({ id, overallScore, scoredAt, role, comparison }) =>
      overallScore !== null &&
      (id === selectedId || comparison?.status === "comparable")
        ? [{ id, overallScore, scoredAt, role }]
        : [],
    )
    .reverse();
  if (points.length < 2) return null;

  return (
    <figure className="space-y-2 rounded-lg border border-line bg-canvas px-3 py-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
        <span className="font-semibold">Compatible score trend</span>
        <span className={muted}>Select a bar to open its assessment</span>
      </figcaption>
      <div className="flex items-stretch gap-2">
        <div
          aria-hidden="true"
          className={`flex flex-col justify-between pt-6 text-[10px] tabular-nums ${muted}`}
        >
          <span>100</span>
          <span className="self-end">0</span>
        </div>
        <ol
          aria-label="Developer Scores from oldest to newest"
          className="score-chart grid h-32 min-w-0 flex-1 grid-flow-col auto-cols-fr items-end gap-0.5 border-b border-line bg-clip-content bg-origin-content pt-6 sm:h-40 sm:gap-1"
        >
          {points.map(({ id, overallScore, scoredAt, role }) => (
            <li
              key={id}
              className="relative flex h-full min-w-0 flex-col justify-end [&>span:last-child]:absolute [&>span:last-child]:inset-0"
            >
              <span
                aria-hidden="true"
                className={`relative mx-auto block min-h-px w-full max-w-12 rounded-t-sm ${id === selectedId ? "bg-accent" : "bg-accent/60"}`}
                style={{ height: `${overallScore}%` }}
              >
                {points.length <= 5 && (
                  <span className="absolute whitespace-nowrap bottom-full left-1/2 mb-1 -translate-x-1/2 text-[10px] font-semibold text-foreground tabular-nums">
                    {scoreText(overallScore)}
                  </span>
                )}
              </span>
              <Tooltip
                focusable={false}
                text={`${reportDate(scoredAt)} · ${scoreText(overallScore)} / 100${id === selectedId ? " · Selected" : ""}`}
              >
                <Link
                  href={dashboardUrl(role, id)}
                  prefetch={false}
                  className="block h-full w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
                >
                  <span className="sr-only">
                    {reportDate(scoredAt)} · {scoreText(overallScore)} / 100
                  </span>
                </Link>
              </Tooltip>
            </li>
          ))}
        </ol>
      </div>
      <div className={`flex flex-wrap justify-between gap-1 text-xs ${muted}`}>
        {[points[0], points[points.length - 1]].map(({ id, scoredAt }) => (
          <time dateTime={scoredAt} key={id}>
            {scoredAt.slice(0, 10)}
          </time>
        ))}
      </div>
    </figure>
  );
}
