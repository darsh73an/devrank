import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CandidateReportQuerySchema,
  DEVELOPER_ROLE_METADATA,
} from "@devrank/contracts";
import { Alert, Badge, Card, CardContent } from "../../../../components/ui";
import { Icon } from "../../../../components/ui/Icon";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { getSessionToken, requireRole } from "../../../../lib/session";
import {
  accountsResponse,
  candidatePath,
  consentResponse,
  statusResponse,
} from "../onboarding/data";
import { dashboardResponse, reportResponse, shareStatusResponse } from "./data";
import { DashboardEvaluation } from "./DashboardEvaluation";
import {
  ConnectedPlatforms,
  RecentActivity,
  Recommendations,
} from "./DashboardSections";
import { AssessmentComparison, ScoreProgression } from "./EvaluationHistory";
import {
  recommendNextSteps,
  evaluationSetup,
  profileEditor,
} from "./recommendations";
import { ReportView } from "./ReportView";
import { ShareControls } from "./ShareControls";
import { dashboardUrl, linkStyle, muted, reportDate } from "./score-format";

export const metadata = { title: "Candidate dashboard" };

export default async function CandidateDashboard({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; scoreId?: string }>;
}) {
  const account = await requireRole("candidate");
  const token = await getSessionToken();
  const targetRole = account.candidateProfile?.targetRole ?? null;
  const { role, scoreId } = await searchParams;
  const query = CandidateReportQuerySchema.safeParse({ role, scoreId });
  const reportRole = query.data?.role ?? targetRole ?? undefined;
  const params = new URLSearchParams();
  if (reportRole && (!query.data?.scoreId || query.data?.role))
    params.set("role", reportRole);
  if (query.data?.scoreId) params.set("scoreId", query.data.scoreId);
  const results = await Promise.allSettled([
    query.success
      ? requestApi(`/api/v1/report?${params}`, token, reportResponse)
      : Promise.resolve(null),
    requestApi(`${candidatePath}/status`, token, statusResponse),
    requestApi(`${candidatePath}/platforms`, token, accountsResponse),
    requestApi(`${candidatePath}/consents`, token, consentResponse),
    requestApi(`${candidatePath}/scorecard/share`, token, shareStatusResponse),
    requestApi(`${candidatePath}/dashboard`, token, dashboardResponse),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      if (!(result.reason instanceof ApiClientError)) throw result.reason;
      if (result.reason.status === 401) redirect("/sign-in");
    }
  }
  const [reportResult, status, accounts, consents, share, context] = results;
  const report =
    reportResult.status === "fulfilled" ? reportResult.value : null;
  const score = report?.latestScore;
  const actualRole = score?.role ?? reportRole;
  const permissions =
    consents.status === "fulfilled" ? consents.value.permissions : undefined;
  const data = context.status === "fulfilled" ? context.value : undefined;
  const platforms =
    accounts.status === "fulfilled" ? accounts.value : undefined;
  const evaluation = status.status === "fulfilled" ? status.value : undefined;
  const lastRun = evaluation?.latestRun;
  const headerShowsScoreDate = Boolean(
    score &&
    (!lastRun ||
      (lastRun.status === "done" && lastRun.id === score.collectionRunId)),
  );
  const lastEvaluationDate =
    (headerShowsScoreDate ? score?.scoredAt : undefined) ??
    lastRun?.completedAt ??
    lastRun?.startedAt ??
    lastRun?.createdAt ??
    score?.scoredAt;
  const canEvaluate = Boolean(targetRole && permissions?.data_collection);
  const recommendations = recommendNextSteps({
    context: data,
    evaluation,
    accounts: platforms,
    report: query.data?.scoreId ? null : report,
    setupPending:
      !targetRole ||
      permissions?.data_collection === false ||
      (!!platforms && !platforms.length && !lastRun),
  });
  const retryUrl = dashboardUrl(actualRole, query.data?.scoreId);

  return (
    <section className="space-y-4">
      <Card as="header">
        <CardContent className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <h1 className="break-words text-2xl font-semibold tracking-tight">
              {account.name?.trim()
                ? `Welcome, ${account.name.trim()}`
                : "Welcome to your dashboard"}
            </h1>
            {data?.profile.headline && (
              <p className="break-words text-sm">{data.profile.headline}</p>
            )}
            <div className={`flex flex-wrap gap-x-4 gap-y-1 text-sm ${muted}`}>
              {targetRole && (
                <span>
                  Target role · {DEVELOPER_ROLE_METADATA[targetRole].label}
                </span>
              )}
              <span>
                Last evaluation ·{" "}
                {lastEvaluationDate ? (
                  <time dateTime={lastEvaluationDate}>
                    {reportDate(lastEvaluationDate)}
                  </time>
                ) : evaluation ? (
                  "None yet"
                ) : (
                  "Unavailable"
                )}
              </span>
            </div>
            {data && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor="profile-completeness">
                  Profile {data.profile.completeness.percentage}% complete
                </label>
                <meter
                  id="profile-completeness"
                  className="score-meter h-2 w-24"
                  value={data.profile.completeness.percentage}
                  max={100}
                />
              </div>
            )}
          </div>
          <nav
            aria-label="Dashboard shortcuts"
            className="flex flex-wrap gap-2"
          >
            <Link
              href={canEvaluate ? "#evaluation" : evaluationSetup}
              className="action action-primary"
            >
              <Icon name="pipeline" />{" "}
              {canEvaluate ? "Evaluation" : "Evaluation setup"}
            </Link>
            <Link href={profileEditor} className="action action-secondary">
              <Icon name="pencil" /> Edit profile
            </Link>
            <Link href="#scorecard-sharing" className="action action-secondary">
              <Icon name="external" /> Share scorecard
            </Link>
          </nav>
        </CardContent>
      </Card>

      <section
        id="assessment-overview"
        className="scroll-mt-20 space-y-3"
        aria-labelledby="assessment-heading"
      >
        <h2 id="assessment-heading" className="font-semibold">
          Assessment overview
        </h2>
        {report ? (
          <>
            <ReportView
              report={report}
              section="overview"
              hideOverviewDate={headerShowsScoreDate}
              viewingHistory={Boolean(query.data?.scoreId)}
            />
            {score && <AssessmentComparison report={report} />}
          </>
        ) : (
          <Alert variant="error">
            {reportResult.status === "rejected" &&
            reportResult.reason.status !== 404
              ? "The assessment report is temporarily unavailable."
              : "This assessment snapshot is unavailable."}{" "}
            <a href={dashboardUrl(reportRole)} className={linkStyle}>
              Open latest assessment
            </a>
          </Alert>
        )}
        <div id="evaluation" className="scroll-mt-20">
          {evaluation && platforms && permissions ? (
            <DashboardEvaluation
              key={evaluation.latestRun?.id ?? "no-run"}
              initial={evaluation}
              accounts={platforms.map((platform) => ({
                ...platform,
                verificationToken: null,
                verificationExpiresAt: null,
              }))}
              consent={canEvaluate}
            />
          ) : (
            <Alert variant="warning">
              Evaluation status is temporarily unavailable.{" "}
              <a href={retryUrl} className={linkStyle}>
                Reload dashboard
              </a>
            </Alert>
          )}
        </div>
      </section>

      <Recommendations
        items={recommendations}
        partial={!data || !platforms || !evaluation || !report}
      />
      <ScoreProgression report={report} role={actualRole} />
      <ConnectedPlatforms
        accounts={platforms}
        observations={data?.observations}
        unavailable={evaluation?.manualFallbackPlatforms}
      />
      <RecentActivity items={data?.activity} />

      <section className="space-y-3" aria-labelledby="breakdown-heading">
        <h2 id="breakdown-heading" className="font-semibold">
          Detailed assessment breakdown
        </h2>
        {score && report ? (
          <ReportView report={report} section="details" />
        ) : (
          <p className={`text-sm ${muted}`}>
            Component details and exports appear here when a snapshot is
            available.
          </p>
        )}
        <section
          id="scorecard-sharing"
          className="scroll-mt-20 space-y-2"
          aria-label="Sharing and data permissions"
        >
          {permissions && share.status === "fulfilled" ? (
            <ShareControls
              scoreId={score?.id}
              allowed={permissions.scorecard_sharing}
              initialStatus={share.value}
            />
          ) : (
            <Alert variant="warning">
              Scorecard sharing controls are temporarily unavailable.
            </Alert>
          )}
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">Recruiter discovery</h3>
                <Badge
                  variant={
                    permissions?.recruiter_discovery ? "success" : "default"
                  }
                >
                  {permissions
                    ? permissions.recruiter_discovery
                      ? "Enabled"
                      : "Off"
                    : "Status unavailable"}
                </Badge>
              </div>
              <Link
                href="/candidate/onboarding?step=consent"
                className={`text-sm ${linkStyle}`}
              >
                Manage data permissions
              </Link>
            </CardContent>
          </Card>
        </section>
      </section>
    </section>
  );
}
