import Link from "next/link";
import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  type DeveloperRole,
} from "@devrank/contracts";
import { Badge, Card, CardContent } from "../../../../components/ui";
import { ScoreTrend } from "./ScoreTrend";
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

function scoringVersion({ scoringVersion, scoringRuleVersion }: HistoryItem) {
  return scoringVersion || scoringRuleVersion
    ? `Scoring v${scoringVersion ?? "?"} · Rule v${scoringRuleVersion ?? "?"}`
    : "Scoring version unavailable";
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
  controls,
}: {
  history: Report["history"];
  score: NonNullable<Report["latestScore"]>;
  controls?: React.ReactNode;
}) {
  const componentLabels = new Map(
    score.componentBreakdown.map(({ key, label }) => [key, label]),
  );
  return (
    <Card as="section">
      <CardContent className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {controls
              ? "Score progression"
              : `Evaluation history · ${DEVELOPER_ROLE_METADATA[score.role].shortLabel}`}
          </h2>
          {controls}
        </div>
        {controls && (
          <p className={`text-xs ${muted}`}>
            Chart shows the selected scoring configuration. History lists up to
            20 snapshots for the selected role.
          </p>
        )}
        <ScoreTrend history={history} selectedId={score.id} />
        {history.length > 1 &&
          !history.some(
            ({ comparison }) => comparison?.status === "comparable",
          ) && (
            <p className={`text-sm ${muted}`}>
              A trend appears once two scored assessments use matching rules and
              versions.
            </p>
          )}
        {history.length <= 1 && (
          <p className={`text-sm ${muted}`}>
            No earlier evaluations for this role.
          </p>
        )}
        <ul className="divide-y divide-line">
          {history.map((item) => {
            const { id, role, scoredAt, overallScore, readiness, comparison } =
              item;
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
                      prefetch={false}
                      aria-current={selected ? "page" : undefined}
                      className={linkStyle}
                    >
                      <time dateTime={scoredAt}>{reportDate(scoredAt)}</time>
                    </Link>
                    {selected && <Badge>Selected</Badge>}
                    <span className={`text-xs ${muted}`}>
                      {scoringVersion(item)}
                    </span>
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
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

export function ScoreProgression({
  report,
  role,
}: {
  report: Report | null;
  role?: DeveloperRole;
}) {
  const controls = (
    <form
      action="/candidate/dashboard#score-progression"
      method="get"
      className="flex flex-wrap items-center gap-2"
    >
      <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
        Role
        <select
          key={role}
          name="role"
          defaultValue={role ?? ""}
          className="form-control min-h-10 w-auto max-w-full"
        >
          {!role && (
            <option value="" disabled>
              Choose a role
            </option>
          )}
          {DeveloperRoleSchema.options.map((value) => (
            <option key={value} value={value}>
              {DEVELOPER_ROLE_METADATA[value].shortLabel}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="action action-secondary min-h-10">
        Apply
      </button>
    </form>
  );
  return (
    <div
      id="score-progression"
      tabIndex={-1}
      role="region"
      aria-label="Assessment history"
      className="scroll-mt-20"
    >
      {report?.latestScore ? (
        <EvaluationHistory
          history={report.history}
          score={report.latestScore}
          controls={controls}
        />
      ) : (
        <Card as="section">
          <CardContent className="space-y-2">
            <h2 className="font-semibold">Score progression</h2>
            {controls}
            <p className={`text-sm ${muted}`}>
              {report
                ? "No scored evaluations for this role yet."
                : "Score history is unavailable for this selection."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function AssessmentComparison({ report }: { report: Report }) {
  const { latestScore: score, difference } = report;
  if (!score) return null;
  const baseline =
    report.comparisonBaseline ??
    report.history.find(({ id }) => id === difference?.priorScoreId);
  return (
    <Card as="section">
      <CardContent className="space-y-2">
        <h2 className="font-semibold">Assessment comparison</h2>
        {difference &&
        baseline &&
        baseline.id === difference.priorScoreId &&
        difference.currentScoreId === score.id ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Badge>{signed(difference.overallScoreDelta)} points</Badge>
              <Link
                prefetch={false}
                href={dashboardUrl(baseline.role, baseline.id)}
                className={linkStyle}
              >
                <time dateTime={baseline.scoredAt}>
                  {reportDate(baseline.scoredAt)}
                </time>
              </Link>
              <span aria-hidden="true">→</span>
              <span className="sr-only"> to </span>
              <time dateTime={score.scoredAt}>
                {reportDate(score.scoredAt)}
              </time>
            </div>
            <dl className="grid gap-2 text-sm sm:grid-cols-3">
              <div>
                <dt className={muted}>Developer Score</dt>
                <dd>
                  {baseline.overallScore == null
                    ? "Unavailable"
                    : scoreText(baseline.overallScore)}{" "}
                  →{" "}
                  {score.overallScore == null
                    ? "Unavailable"
                    : scoreText(score.overallScore)}
                </dd>
              </div>
              <div>
                <dt className={muted}>Interview readiness · experimental</dt>
                <dd>
                  {baseline.readiness ?? "Unavailable"} →{" "}
                  {score.readiness ?? "Unavailable"}
                </dd>
              </div>
              <div>
                <dt className={muted}>Components with evidence</dt>
                <dd>
                  {
                    difference.components.filter(
                      ({ previousAvailable }) => previousAvailable,
                    ).length
                  }{" "}
                  →{" "}
                  {
                    difference.components.filter(
                      ({ currentAvailable }) => currentAvailable,
                    ).length
                  }{" "}
                  of {difference.components.length}
                </dd>
              </div>
            </dl>
            <details className="text-sm">
              <summary className="w-fit cursor-pointer font-medium text-accent">
                Component changes
              </summary>
              <ul className="mt-2 divide-y divide-line rounded-md border border-line px-3">
                {difference.components.map((component) => (
                  <li
                    key={component.key}
                    className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
                  >
                    <span>
                      {score.componentBreakdown.find(
                        ({ key }) => key === component.key,
                      )?.label ?? component.key}
                    </span>
                    <span className={muted}>
                      {component.rawScoreDelta !== null &&
                      component.weightedScoreDelta !== null
                        ? `${signed(component.rawScoreDelta)} raw · ${signed(component.weightedScoreDelta)} weighted points`
                        : component.currentAvailable
                          ? "Evidence gained"
                          : component.previousAvailable
                            ? "Evidence lost"
                            : "Evidence unavailable in both"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <p className={`text-sm ${muted}`}>
            {score.isInsufficientData
              ? "This assessment has insufficient evidence for a score comparison."
              : "No earlier compatible assessment. Comparisons require sufficient evidence, the same role, and matching scoring rules and versions."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
