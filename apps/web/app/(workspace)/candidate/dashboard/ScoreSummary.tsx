import {
  DEVELOPER_ROLE_METADATA,
  type PublicScorecardSchema,
} from "@devrank/contracts";
import type { ReactNode } from "react";
import { Badge, Card, CardContent } from "../../../../components/ui";
import { Icon } from "../../../../components/ui/Icon";
import { muted, percent, reportDate, scoreText } from "./score-format";

type Score = Omit<ReturnType<typeof PublicScorecardSchema.parse>, "expiresAt">;

export function ScoreSummary({
  score,
  readinessDetail,
  trustDetail,
}: {
  score: Score;
  readinessDetail?: ReactNode;
  trustDetail?: ReactNode;
}) {
  const {
    overallScore,
    readiness,
    scoredAt,
    role,
    dataTrustScore,
    confidenceLevel,
  } = score;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Card as="section" className="score-card">
        <CardContent className="space-y-2 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm">
              <Icon name="chart" className="text-accent" />
              Developer Score
            </h2>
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
          <p className="score-value tabular-nums">
            {overallScore === null ? (
              "—"
            ) : (
              <>
                {scoreText(overallScore)}{" "}
                <span className={`text-sm font-normal ${muted}`}>/ 100</span>
              </>
            )}
          </p>
          {overallScore !== null && (
            <meter
              className="score-meter block h-2 w-full"
              aria-label="Developer Score"
              min={0}
              max={100}
              value={overallScore}
            />
          )}
          <p className={`text-xs ${muted}`}>
            {DEVELOPER_ROLE_METADATA[role].shortLabel} · Deterministic
            assessment · <time dateTime={scoredAt}>{reportDate(scoredAt)}</time>
          </p>
          {readinessDetail}
        </CardContent>
      </Card>
      <Card as="section" className="score-card score-card-trust">
        <CardContent className="space-y-2 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm">
              <Icon name="shield" className="text-[var(--color-trust)]" />
              Data Trust Score
            </h2>
            {dataTrustScore !== null && (
              <Badge>{confidenceLevel.replaceAll("_", " ")} confidence</Badge>
            )}
          </div>
          <p className="score-value tabular-nums">
            {dataTrustScore === null ? "—" : percent(dataTrustScore)}
          </p>
          {dataTrustScore !== null && (
            <meter
              className="score-meter block h-2 w-full"
              aria-label="Data Trust Score"
              min={0}
              max={1}
              value={dataTrustScore}
            />
          )}
          {trustDetail ?? (
            <p className={`text-xs ${muted}`}>
              {dataTrustScore === null
                ? "No trust ratio is available for this snapshot."
                : "Share of scored observations from fetched or verified sources."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
