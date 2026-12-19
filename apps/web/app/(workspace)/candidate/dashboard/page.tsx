import { ContactForm } from "../../../contact/Form";
import {
  PageHeader,
  SectionHeader,
} from "../../../../components/ui/PageLayout";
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
import { recommendNextSteps, evaluationSetup } from "./recommendations";
import { ReportView } from "./ReportView";
import { ShareControls } from "./ShareControls";
import { dashboardUrl, linkStyle, muted } from "./score-format";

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
  const setupStep = account.candidateProfile?.onboardingStep;
  const setupReady =
    Boolean(targetRole) &&
    (setupStep === "evaluation" || (!setupStep && !!lastRun));
  const canEvaluate = Boolean(targetRole && permissions?.data_collection);
  const showStatus = Boolean(
    lastRun || (setupReady && permissions?.data_collection),
  );
  const primaryAction =
    lastRun && lastRun.status !== "done" && lastRun.status !== "failed"
      ? { href: "#evaluation", label: "View evaluation progress" }
      : lastRun?.status === "failed"
        ? { href: "#evaluation", label: "Review failed evaluation" }
        : score
          ? { href: "#assessment-details", label: "Review assessment" }
          : setupReady && permissions?.data_collection
            ? {
                href: evaluationSetup + "?step=evaluation",
                label: "Review and submit",
              }
            : {
                href: evaluationSetup,
                label: targetRole ? "Continue setup" : "Start evaluation setup",
              };
  const recommendations = recommendNextSteps({
    context: data,
    evaluation,
    accounts: platforms,
    report: query.data?.scoreId ? null : report,
    setupPending: !setupReady || permissions?.data_collection === false,
  });
  const retryUrl = dashboardUrl(actualRole, query.data?.scoreId);

  return (
    <div className="space-y-5">
      <PageHeader
        title={
          account.name?.trim()
            ? `Welcome, ${account.name.trim()}`
            : "Candidate dashboard"
        }
        description={
          <div className="space-y-1">
            {data?.profile.headline && (
              <p className="break-words">{data.profile.headline}</p>
            )}
            <p>
              {targetRole
                ? `Target role · ${DEVELOPER_ROLE_METADATA[targetRole].label}`
                : "Get a role-specific assessment of your coding and project evidence."}
            </p>
          </div>
        }
        actions={
          <Link href={primaryAction.href} className="action action-primary">
            <Icon name="pipeline" /> {primaryAction.label}
          </Link>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <section
          id="assessment-overview"
          className="min-w-0 scroll-mt-20 space-y-3"
          aria-labelledby="assessment-heading"
        >
          <SectionHeader id="assessment-heading">
            Assessment overview
          </SectionHeader>
          {report ? (
            score ? (
              <ReportView
                report={report}
                section="overview"
                viewingHistory={Boolean(query.data?.scoreId)}
              />
            ) : (
              <Card>
                <CardContent className="space-y-2 sm:p-6">
                  <h3 className="text-lg font-semibold">
                    Your first assessment
                  </h3>
                  <p className={`max-w-prose text-sm ${muted}`}>
                    Your score, readiness and evidence sources will appear here
                    when DevRank finishes evaluating your evidence for the
                    selected role.
                  </p>
                  {!lastRun && (
                    <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                      {[
                        "Choose a target role",
                        "Add evidence and review permissions",
                        "Submit your evaluation",
                      ].map((label, index) => (
                        <li
                          key={label}
                          className="flex items-start gap-2 rounded-lg bg-surface-muted p-3"
                        >
                          <span
                            className="font-semibold text-accent"
                            aria-hidden="true"
                          >
                            {index + 1}
                          </span>
                          {label}
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>
            )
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
        </section>

        <Recommendations
          items={recommendations.filter(
            ({ href }) => href !== primaryAction.href,
          )}
          partial={!data || !platforms || !evaluation || !report}
          profilePercentage={data?.profile.completeness.percentage}
        />
      </div>

      {report?.assessmentWithheldReason && (
        <p className="text-sm font-medium text-caution">
          Private exploratory assessment
        </p>
      )}
      {score && (
        <nav aria-label="Assessment shortcuts" className="flex flex-wrap gap-2">
          <Link href="#score-progression" className="action action-secondary">
            Score history &amp; comparison
          </Link>
          {!report?.assessmentWithheldReason && (
            <a
              className="action action-secondary"
              href={`/candidate/dashboard/assessment.pdf?scoreId=${encodeURIComponent(score.id)}&role=${score.role}`}
            >
              <Icon name="file" /> Download assessment PDF
            </a>
          )}
          <Link href="#scorecard-sharing" className="action action-secondary">
            Share scorecard
          </Link>
        </nav>
      )}

      {showStatus && (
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
              collapseCompleted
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
      )}
      {!evaluation && !showStatus && (
        <Alert variant="warning">
          Evaluation status is temporarily unavailable.{" "}
          <a href={retryUrl} className={linkStyle}>
            Reload dashboard
          </a>
        </Alert>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <ScoreProgression report={report} role={actualRole} />
          {score && report && <AssessmentComparison report={report} />}
        </div>
        <div className="min-w-0 space-y-4">
          <ConnectedPlatforms
            accounts={platforms}
            observations={data?.observations}
            unavailable={evaluation?.manualFallbackPlatforms}
          />
          <RecentActivity items={data?.activity} />
        </div>
      </div>

      <section
        id="assessment-details"
        className="scroll-mt-20 space-y-3"
        aria-labelledby="breakdown-heading"
      >
        <SectionHeader id="breakdown-heading">
          Detailed assessment breakdown
        </SectionHeader>
        {score && report ? (
          <>
            <ReportView report={report} section="details" pdfInToolbar />
            {score.componentBreakdown.length > 0 && (
              <details key={score.id}>
                <summary className="cursor-pointer py-3">
                  Report a suspected assessment error
                </summary>
                <p className="text-sm">
                  Support can review this snapshot and explain the resolution in
                  your ticket. The original assessment stays unchanged.
                </p>
                <ContactForm
                  signedIn
                  name={account.name ?? ""}
                  email={account.email ?? ""}
                  subject="Assessment review request"
                  assessment={{
                    id: score.id,
                    components: score.componentBreakdown.map(
                      ({ key, label }) => ({ key, label }),
                    ),
                  }}
                />
              </details>
            )}
          </>
        ) : (
          <p className={`text-sm ${muted}`}>
            Component details and exports appear here when a snapshot is
            available.
          </p>
        )}
      </section>
      <section
        id="scorecard-sharing"
        className="scroll-mt-20 space-y-2"
        aria-label="Sharing and data permissions"
      >
        {permissions && share.status === "fulfilled" ? (
          <ShareControls
            supportedScore={report?.supportedScore}
            scoreId={score?.id}
            assessmentWithheldReason={report?.assessmentWithheldReason}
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
    </div>
  );
}
