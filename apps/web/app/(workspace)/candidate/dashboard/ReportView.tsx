import { Icon } from "../../../../components/ui/Icon";
import Link from "next/link";
import {
  CandidateReportExportDataSchema,
  DEVELOPER_ROLE_METADATA,
  PLATFORM_METADATA,
} from "@devrank/contracts";
import {
  EvidenceTrustBadges,
  VerifiedOwnership,
} from "../../../../components/EvidenceTrust";
import {
  Badge,
  Card,
  CardContent,
  EmptyState,
} from "../../../../components/ui";
import type { Report } from "./data";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { EvaluationHistory } from "./EvaluationHistory";
import { ReportExport } from "./ReportExport";
import { observedSkills } from "./evidence-labels";
import {
  componentDescriptions,
  explainReadiness,
  ReadinessExplanation,
  TrustExplanation,
} from "./ScoreExplanation";
import { ScoreSummary } from "./ScoreSummary";
import {
  dashboardUrl,
  githubFile,
  linkStyle,
  muted,
  percent,
  reportDate,
  scoreText,
  signed,
} from "./score-format";

const componentAnchor = (key: string) => `component-${encodeURIComponent(key)}`;

function EvidenceOverview({ report }: { report: Report }) {
  const { evidence, latestScore: score } = report;
  const skills = observedSkills(evidence);
  const requiredKeys = new Set([
    ...evidence.missingRequiredComponents,
    ...(score?.componentBreakdown
      .filter(({ isRequired, status }) => isRequired && status !== "observed")
      .map(({ key }) => key) ?? []),
  ]);
  const required = [...requiredKeys].map(
    (key) =>
      score?.componentBreakdown.find((component) => component.key === key)
        ?.label ?? key,
  );
  return (
    <Card as="section">
      <CardContent className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="evidence-coverage"
            className="flex scroll-mt-20 items-center gap-2 text-sm"
          >
            <Icon name="shield" className="text-accent" /> Skill and evidence
            coverage
          </h2>
          <EvidenceDrawer evidence={evidence} />
        </div>
        <EvidenceTrustBadges trust={evidence.evidenceTrust} />
        <div className="space-y-1">
          <h3 className="text-xs font-semibold">Repository skill signals</h3>
          {skills.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {skills.map((skill) => (
                <li key={skill}>
                  <Badge>{skill}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`text-sm ${muted}`}>
              No commit-pinned skill signals recorded.
            </p>
          )}
        </div>
        <div className="space-y-1">
          <h3 className="text-xs font-semibold">
            Verified account ownership at assessment time
          </h3>
          {evidence.verifiedOwnershipPlatforms.length ? (
            <VerifiedOwnership
              platforms={evidence.verifiedOwnershipPlatforms}
            />
          ) : (
            <p className={`text-sm ${muted}`}>
              {evidence.ownershipAttributionKnown
                ? "No direct ownership recorded in this snapshot."
                : "Ownership attribution is unavailable for this snapshot."}
            </p>
          )}
        </div>
        {!!(
          required.length ||
          evidence.missingPlatforms.length ||
          evidence.repositoryShortfall ||
          evidence.platformShortfall
        ) && (
          <div className="space-y-1">
            <h3 className="text-xs font-semibold">Evidence gaps</h3>
            <ul className={`space-y-0.5 text-sm ${muted}`}>
              {required.length > 0 && (
                <li>
                  Required components without observed evidence ·{" "}
                  {required.join(", ")}
                </li>
              )}
              {evidence.missingPlatforms.length > 0 && (
                <li>
                  Missing required platform evidence ·{" "}
                  {evidence.missingPlatforms
                    .map((platform) => PLATFORM_METADATA[platform].displayName)
                    .join(", ")}
                </li>
              )}
              {!!evidence.platformShortfall && (
                <li>
                  Platform observations still needed ·{" "}
                  {evidence.platformShortfall}
                </li>
              )}
              {!!evidence.repositoryShortfall && (
                <li>
                  Qualifying repositories still needed ·{" "}
                  {evidence.repositoryShortfall}
                </li>
              )}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Feedback({ report }: { report: Report }) {
  const feedback = report.feedbackReport;
  const componentNames = new Map(
    report.latestScore?.componentBreakdown.map(({ key, label }) => [
      key,
      label,
    ]),
  );
  return (
    <Card as="section">
      <CardContent className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="advisory-feedback"
            className="scroll-mt-20 flex items-center gap-2 text-sm"
          >
            <Icon name="spark" className="text-accent" />
            Advisory feedback
          </h2>
          {feedback && (
            <Badge variant="info">
              {feedback.source === "openai"
                ? "AI-generated"
                : feedback.source === "deterministic"
                  ? "Rules-based fallback"
                  : "Source unavailable"}
            </Badge>
          )}
        </div>
        {feedback ? (
          <>
            <p className="break-words text-sm">{feedback.summary}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["Strengths", feedback.strengths],
                  ["Skill gaps", feedback.gaps],
                ] as const
              ).map(([title, items]) => (
                <div
                  key={title}
                  className="space-y-1 rounded-lg border border-line bg-canvas p-3"
                >
                  <h3 className="text-sm font-semibold">{title}</h3>
                  {items.length ? (
                    <ul className="list-disc space-y-1 pl-4 text-sm">
                      {items.map((item, index) => (
                        <li className="break-words" key={index}>
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`text-sm ${muted}`}>None recorded.</p>
                  )}
                </div>
              ))}
            </div>
            {feedback.actionPlan.length > 0 && (
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">
                  Recommended improvements
                </h3>
                <ol className="divide-y divide-line">
                  {feedback.actionPlan.map(
                    (
                      {
                        title,
                        description,
                        priority,
                        targetComponent,
                        estimatedImpact,
                      },
                      index,
                    ) => (
                      <li key={index} className="space-y-0.5 py-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="break-words text-sm">{title}</h4>
                          <Badge>{priority} priority</Badge>
                        </div>
                        <p className={`break-words ${muted}`}>{description}</p>
                        {estimatedImpact && (
                          <p className={`break-words text-xs ${muted}`}>
                            {estimatedImpact}
                          </p>
                        )}
                        {targetComponent &&
                          componentNames.has(targetComponent) && (
                            <a
                              className={`text-xs ${linkStyle}`}
                              href={`#${componentAnchor(targetComponent)}`}
                            >
                              {componentNames.get(targetComponent)}
                            </a>
                          )}
                      </li>
                    ),
                  )}
                </ol>
              </div>
            )}
            {feedback.groundingCitations.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">
                  Feedback citations
                </summary>
                <ul className={`mt-2 space-y-1 ${muted}`}>
                  {feedback.groundingCitations.map(
                    ({ sourceType, sourceId, label, detail }, index) => (
                      <li className="break-words" key={index}>
                        {sourceType === "score_component" &&
                        sourceId &&
                        componentNames.has(sourceId) ? (
                          <a
                            href={`#${componentAnchor(sourceId)}`}
                            className={linkStyle}
                          >
                            {label}
                          </a>
                        ) : (
                          <strong>{label}</strong>
                        )}{" "}
                        · {detail}
                      </li>
                    ),
                  )}
                </ul>
              </details>
            )}
            <p className={`text-xs ${muted}`}>
              Advisory only ·{" "}
              <time dateTime={feedback.generatedAt}>
                {reportDate(feedback.generatedAt)}
              </time>
            </p>
          </>
        ) : (
          <p className={`text-sm ${muted}`}>
            Advisory feedback is unavailable for this snapshot.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function CodeAnalysis({ report }: { report: Report }) {
  return (
    <Card as="section">
      <CardContent className="space-y-2 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm">
          <Icon name="code" className="text-accent" />
          Repository code analysis
        </h2>
        {report.codeAnalysisReports.length === 0 && (
          <p className={`text-sm ${muted}`}>
            No advisory code analysis recorded for this snapshot.
          </p>
        )}
        {report.codeAnalysisReports.map((analysis) => {
          const repository = report.evidence.repositoryEvidences.find(
            ({ id }) => id === analysis.repositoryEvidenceId,
          );
          const name = repository?.repoFullName;
          const commit = name && githubFile(name, analysis.commitSha);
          return (
            <details
              key={analysis.repositoryEvidenceId}
              className="rounded-md border border-line px-3 py-2 text-sm"
            >
              <summary className="cursor-pointer break-all font-medium">
                {name ?? "Repository analysis"}{" "}
                <Badge variant="info">
                  {analysis.source === "openai"
                    ? "AI advisory"
                    : "Rules-based advisory"}
                </Badge>
              </summary>
              <p className={`mt-2 text-xs ${muted}`}>
                {analysis.filesAnalyzed} sampled files ·{" "}
                {commit ? (
                  <a
                    className={linkStyle}
                    href={commit}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Commit {analysis.commitSha.slice(0, 12)}
                  </a>
                ) : (
                  "Commit link unavailable"
                )}
              </p>
              {analysis.findings.length ? (
                <ul className="mt-2 space-y-2">
                  {analysis.findings.map(
                    ({ category, detail, file }, index) => {
                      const href =
                        name && githubFile(name, analysis.commitSha, file.path);
                      return (
                        <li key={index} className="space-y-0.5">
                          <p className="break-words">
                            <span className="font-medium capitalize">
                              {category}
                            </span>{" "}
                            · {detail}
                          </p>
                          <p className={`break-all text-xs ${muted}`}>
                            {href ? (
                              <a
                                className={linkStyle}
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {file.path}
                              </a>
                            ) : (
                              file.path
                            )}
                          </p>
                        </li>
                      );
                    },
                  )}
                </ul>
              ) : (
                <p className={`mt-2 text-sm ${muted}`}>
                  No findings in the sampled files.
                </p>
              )}
            </details>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function ReportView({
  report,
  viewingHistory = false,
  section = "all",
  pdfInToolbar = false,
}: {
  report: Report;
  viewingHistory?: boolean;
  section?: "all" | "overview" | "details";
  pdfInToolbar?: boolean;
}) {
  const score = report.latestScore;
  const diff = report.difference;
  if (!score)
    return (
      <Card>
        <CardContent>
          <EmptyState
            title="No assessment available for this role"
            description="Assessments appear here after evidence is collected and scored."
            action={
              <Link
                className="action action-secondary"
                href="/candidate/onboarding"
              >
                Review evaluation setup
              </Link>
            }
          />
        </CardContent>
      </Card>
    );
  const readiness = explainReadiness(score, report.evidence);
  const overview = (
    <div className="space-y-3">
      {report.newerPrivateScoreId && (
        <p className="text-sm">
          A newer run lacked sufficient verified evidence. The earlier published
          assessment remains selected.{" "}
          <Link
            className={linkStyle}
            href={dashboardUrl(score.role, report.newerPrivateScoreId)}
          >
            Review the newer private result
          </Link>
        </p>
      )}
      {viewingHistory && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge>Selected snapshot</Badge>
          <Link className={linkStyle} href={dashboardUrl(score.role)}>
            View latest {DEVELOPER_ROLE_METADATA[score.role].shortLabel}{" "}
            assessment
          </Link>
        </div>
      )}
      <p className="text-sm font-medium">
        Private exploratory assessment · formula{" "}
        {score.scoringVersion ? "v" + score.scoringVersion : "unknown"}
      </p>
      <ScoreSummary
        score={{
          ...score,
          freshness: report.evidence.evidenceTrust?.freshness,
        }}
        readinessDetail={<ReadinessExplanation {...readiness} />}
        trustDetail={<TrustExplanation score={score} />}
        compact={section === "overview"}
      />
      {report.supportedScore?.scoringVersion === 3 && (
        <div className="rounded-lg border border-line bg-surface p-3 text-sm">
          <strong>
            Supported score for sharing ·{" "}
            {report.supportedScore.overallScore ?? "Unavailable"} ·{" "}
            {report.supportedScore.readiness}
          </strong>
          <p className={muted}>
            Experimental readiness · Evidence freshness{" "}
            {report.supportedScore.freshness ?? "unknown"} · formula v3 · rule v
            {report.supportedScore.scoringRuleVersion}
          </p>
          <p>
            Recruiters, scorecards and PDFs use only fetched observations tied
            to verified ownership. Manual totals and deployment checks stay in
            your private report.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer font-medium">
              Supported contributions
            </summary>
            <ul>
              {report.supportedScore.componentBreakdown.map((item) => (
                <li key={item.key}>
                  {item.label} · {percent(item.effectiveWeight)} weight ·{" "}
                  {item.rawScore === null
                    ? item.status
                    : scoreText(item.weightedScore) + " points"}
                </li>
              ))}
            </ul>
            <p>
              Missing optional evidence earns no points. Missing required or
              unavailable weighted evidence gives Insufficient Data. Points
              round separately.
            </p>
          </details>
        </div>
      )}
      {report.evidence.evidenceTrust?.hasUnavailableEvidence && (
        <p className={muted}>
          Review unavailable sources in evidence coverage. If you can confirm
          access or correct a handle, you can request a new evaluation.
        </p>
      )}
    </div>
  );
  if (section === "overview") return overview;
  const exportReport = CandidateReportExportDataSchema.parse({
    assessmentWithheldReason: report.assessmentWithheldReason,
    ...report,
    latestScore: { ...score, readinessExplanation: readiness.reason },
  });
  const hasOverallScore = score.overallScore !== null;
  const strongest = new Set(
    hasOverallScore
      ? score.componentBreakdown
          .filter(
            ({ status, weightedScore }) =>
              status === "observed" && weightedScore > 0,
          )
          .sort((a, b) => b.weightedScore - a.weightedScore)
          .slice(0, 2)
          .map(({ key }) => key)
      : [],
  );
  return (
    <div className="space-y-3">
      {section === "all" && overview}
      <div className="flex flex-wrap items-start gap-2">
        {section === "details" &&
          !pdfInToolbar &&
          !report.assessmentWithheldReason && (
            <a
              className="action action-primary"
              href={`/candidate/dashboard/assessment.pdf?scoreId=${encodeURIComponent(score.id)}&role=${score.role}`}
            >
              <Icon name="file" /> Download assessment PDF
            </a>
          )}
        <ReportExport key={score.id} report={exportReport} />
      </div>
      <Card as="section">
        <CardContent className="space-y-2 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm">
            <Icon name="chart" className="text-accent" />
            Role component breakdown
          </h2>
          {score.componentBreakdown.length === 0 ? (
            <p className={`text-sm ${muted}`}>
              No component breakdown recorded.
            </p>
          ) : (
            <p className={`text-xs ${muted}`}>
              {hasOverallScore
                ? "The Developer Score adds each raw score multiplied by its effective weight, up to 100 points. Displayed points are rounded independently."
                : "Component evidence is shown below. A Developer Score is withheld until the scoring prerequisites are met."}
            </p>
          )}
          {diff && (
            <p className={`text-xs ${muted}`}>
              Versus the{" "}
              <Link
                className={linkStyle}
                href={dashboardUrl(score.role, diff.priorScoreId)}
              >
                compatible prior assessment
              </Link>{" "}
              · Developer Score {signed(diff.overallScoreDelta)} points
              {diff.dataTrustScoreDelta !== null &&
                ` · Data Trust ${signed(diff.dataTrustScoreDelta * 100)} pp`}
            </p>
          )}
          <ul className="divide-y divide-line">
            {score.componentBreakdown.map((component) => {
              const value = component.rawScore;
              const delta = diff?.components.find(
                ({ key }) => key === component.key,
              )?.rawScoreDelta;
              const coverage =
                component.status === "observed"
                  ? component.isLowerBound
                    ? "Lower bound"
                    : value === 0
                      ? "Observed zero"
                      : "Observed"
                  : component.status === "missing"
                    ? "Missing"
                    : "Unavailable";
              return (
                <li
                  key={component.key}
                  id={componentAnchor(component.key)}
                  className="scroll-mt-20 space-y-1.5 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{component.label}</h3>
                      <Badge
                        variant={
                          component.status === "observed"
                            ? "default"
                            : "warning"
                        }
                      >
                        {coverage}
                      </Badge>
                      {strongest.has(component.key) && (
                        <Badge variant="success">Top contribution</Badge>
                      )}
                    </div>
                    <span className="font-semibold tabular-nums">
                      {value === null
                        ? "—"
                        : `${component.isLowerBound ? "≥ " : ""}${scoreText(value)} / 100`}
                    </span>
                  </div>
                  {value !== null && (
                    <meter
                      aria-label={component.label}
                      className="score-meter block h-2 w-full"
                      min={0}
                      max={100}
                      value={value}
                    />
                  )}
                  <p className={`text-xs ${muted}`}>
                    {componentDescriptions.get(component.key) ??
                      "This snapshot records the component score and weights."}
                  </p>
                  <p className={`text-xs tabular-nums ${muted}`}>
                    {component.isRequired ? "Required" : "Optional"} · Role
                    weight {percent(component.weight)} · Effective weight{" "}
                    {percent(component.effectiveWeight)}
                    {hasOverallScore &&
                      ` · ${value === null ? "0" : scoreText(component.weightedScore)} weighted points`}
                    {delta != null && ` · ${signed(delta)} points vs. prior`}
                  </p>
                  {value === null && (
                    <p className={`text-xs ${muted}`}>
                      {component.isRequired
                        ? "Its role weight is reserved with no points earned. This gap blocks Ready."
                        : "Excluded from weighting. Any freed weight is redistributed across observed components."}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      {section === "all" && (
        <EvaluationHistory history={report.history} score={score} />
      )}
      <EvidenceOverview report={report} />
      <Feedback report={report} />
      {section === "all" ? (
        <CodeAnalysis report={report} />
      ) : (
        <details className="rounded-lg border border-line bg-surface p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Technical code analysis
          </summary>
          <div className="mt-3">
            <CodeAnalysis report={report} />
          </div>
        </details>
      )}
    </div>
  );
}
