import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CandidateReportQuerySchema,
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
} from "@devrank/contracts";
import { Alert, Badge, Card, CardContent } from "../../../../components/ui";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { getSessionToken, requireRole } from "../../../../lib/session";
import {
  accountsResponse,
  candidatePath,
  consentResponse,
  statusResponse,
} from "../onboarding/data";
import { reportResponse, shareStatusResponse } from "./data";
import { DashboardEvaluation } from "./DashboardEvaluation";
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
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      if (!(result.reason instanceof ApiClientError)) throw result.reason;
      if (result.reason.status === 401) redirect("/sign-in");
    }
  }
  const [report, status, accounts, consents, share] = results;
  const actualRole =
    (report.status === "fulfilled" && report.value?.latestScore?.role) ||
    reportRole;
  const selectedScore =
    report.status === "fulfilled" ? report.value?.latestScore : null;
  const permissions =
    consents.status === "fulfilled" ? consents.value.permissions : undefined;

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-2xl">
            {account.name
              ? `${account.name}’s dashboard`
              : "Candidate dashboard"}
          </h1>
          <p className={`text-sm ${muted}`}>
            {targetRole
              ? `Target role · ${DEVELOPER_ROLE_METADATA[targetRole].label}`
              : "Choose a target role to start an assessment."}
          </p>
        </div>
        <nav
          aria-label="Dashboard shortcuts"
          className="flex flex-wrap gap-3 text-sm"
        >
          <a href="#evaluation-and-privacy" className={linkStyle}>
            Evaluation and privacy
          </a>
          <Link href="/candidate/onboarding" className={linkStyle}>
            Evaluation setup
          </Link>
        </nav>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
        <div className="min-w-0 space-y-4">
          <nav aria-label="Assessment roles" className="flex flex-wrap gap-1.5">
            {DeveloperRoleSchema.options.map((value) => (
              <Link
                key={value}
                href={dashboardUrl(value)}
                aria-current={actualRole === value ? "page" : undefined}
                className="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm font-medium hover:bg-slate-100 aria-[current=page]:border-blue-300 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-800 dark:border-slate-700 dark:hover:bg-slate-800 dark:aria-[current=page]:bg-blue-950 dark:aria-[current=page]:text-blue-300"
              >
                {DEVELOPER_ROLE_METADATA[value].shortLabel}
              </Link>
            ))}
          </nav>
          {report.status === "fulfilled" && report.value ? (
            <ReportView
              report={report.value}
              viewingHistory={Boolean(query.data?.scoreId)}
            />
          ) : (
            <Alert variant="error">
              {report.status === "rejected" && report.reason.status !== 404
                ? "The assessment report is temporarily unavailable."
                : "This assessment snapshot is unavailable."}{" "}
              <a href={dashboardUrl(reportRole)} className={linkStyle}>
                Open latest assessment
              </a>
            </Alert>
          )}
        </div>
        <aside
          id="evaluation-and-privacy"
          className="min-w-0 scroll-mt-20 space-y-3"
          aria-label="Evaluation and privacy"
        >
          {status.status === "fulfilled" &&
          accounts.status === "fulfilled" &&
          permissions ? (
            (targetRole || status.value.latestRun) && (
              <DashboardEvaluation
                initial={status.value}
                accounts={accounts.value}
                consent={Boolean(targetRole && permissions.data_collection)}
              />
            )
          ) : (
            <Alert variant="warning">
              Evaluation status is temporarily unavailable.{" "}
              <a
                href={dashboardUrl(actualRole, query.data?.scoreId)}
                className={linkStyle}
              >
                Reload dashboard
              </a>
            </Alert>
          )}
          {permissions && share.status === "fulfilled" ? (
            <ShareControls
              scoreId={selectedScore?.id}
              allowed={permissions.scorecard_sharing}
              initialStatus={share.value}
            />
          ) : (
            <Alert variant="warning">
              Scorecard sharing controls are temporarily unavailable.
            </Alert>
          )}
          <Card as="section">
            <CardContent className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Recruiter discovery</h2>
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
        </aside>
      </div>
    </section>
  );
}
