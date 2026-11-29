import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "../../../../components/ui";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { getSessionToken, requireRole } from "../../../../lib/session";
import { CalibrationView } from "./Calibration";
import {
  candidateResponse,
  candidatesResponse,
  jobResponse,
  jobsResponse,
  pipelineResponse,
  recruiterApi,
  calibrationResponse,
  type Candidate,
} from "./data";
import { DiscoveryView } from "./Discovery";
import { JobsView } from "./Jobs";
import { PipelineView } from "./Pipeline";
import {
  discoveryParams,
  getWorkspaceQuery,
  searchString,
  type SearchParams,
  workspaceUrl,
} from "./queries";
import { linkStyle, muted, Panel } from "./ui";
import { WorkspaceFrame } from "./WorkspaceFrame";

export const metadata = { title: "Recruiter dashboard" };

async function Contents({ raw, token }: { raw: SearchParams; token: string }) {
  const q = getWorkspaceQuery(raw);
  const { view, job: jobId, candidate, page, filters } = q;
  if (q.invalidReference)
    return (
      <Alert variant="error">
        This job or candidate reference is invalid.{" "}
        <Link className={linkStyle} href={workspaceUrl({ tab: view })}>
          Reset view
        </Link>
      </Alert>
    );

  try {
    if (view === "calibration") {
      const data = await requestApi(
        `${recruiterApi}/calibration`,
        token,
        calibrationResponse,
      );
      return <CalibrationView data={data} />;
    }

    const job = jobId
      ? await requestApi(`${recruiterApi}/jobs/${jobId}`, token, jobResponse)
      : undefined;
    if (view === "jobs") {
      if (!q.jobs.success)
        return (
          <Alert variant="error">
            Check the job search and status filters.{" "}
            <Link
              className={linkStyle}
              href={workspaceUrl({ tab: view, job: jobId })}
            >
              Reset filters
            </Link>
          </Alert>
        );
      const { items, meta } = await requestApi(
        `${recruiterApi}/jobs?${searchString(q.jobs.data)}`,
        token,
        jobsResponse,
      );
      return (
        <JobsView
          items={items}
          meta={meta}
          query={{
            tab: view,
            job: jobId,
            search: q.jobs.data.search,
            status: q.jobs.data.status,
          }}
          job={job}
        />
      );
    }

    const blind =
      job?.blindReview ||
      (filters.blindReview === undefined
        ? !job
        : filters.blindReview !== "false");
    if (view === "pipeline") {
      if (!job)
        return (
          <Panel>
            <h2 className="text-lg">Interview pipeline</h2>
            <p className={`text-sm ${muted}`}>
              Choose a job listing to review its shortlist, decisions, and stage
              history.
            </p>
            <Link
              className={`text-sm ${linkStyle}`}
              href={workspaceUrl({ tab: "jobs" })}
            >
              View job listings
            </Link>
          </Panel>
        );
      const { items, meta } = await requestApi(
        `${recruiterApi}/jobs/${job.id}/pipeline?${searchString({ blindReview: blind, page, limit: 15 })}`,
        token,
        pipelineResponse,
      );
      return (
        <PipelineView
          job={job}
          items={items}
          meta={meta}
          candidate={candidate}
          blind={items[0]?.blindReview ?? blind}
        />
      );
    }

    const listQuery = searchString(
      discoveryParams({ ...filters, blindReview: blind }, jobId, page),
    );
    if (!q.discovery.success)
      return (
        <DiscoveryView
          blind={blind}
          filters={filters}
          job={job}
          items={[]}
          meta={{ page, limit: 15, total: 0, totalPages: 0 }}
          filterError="Check the discovery filters and try again."
        />
      );
    const { items, meta } = await requestApi(
      `${recruiterApi}/candidates?${listQuery}`,
      token,
      candidatesResponse,
    );
    const effectiveBlind = items[0]?.blindReview ?? blind;
    let detail: Candidate | undefined;
    let detailError: string | undefined;
    if (candidate) {
      try {
        detail = await requestApi(
          `${recruiterApi}/candidates/${candidate}?${searchString({ jobId, blindReview: effectiveBlind })}`,
          token,
          candidateResponse,
        );
      } catch (error) {
        if (!(error instanceof ApiClientError) || error.status === 401)
          throw error;
        detailError =
          error.status === 404
            ? "This candidate is unavailable in the current review."
            : "Candidate details could not be loaded.";
      }
    }
    return (
      <DiscoveryView
        key={`${listQuery}-${effectiveBlind}-${candidate ?? ""}-${items.map((item) => item.candidateProfileId).join(",")}`}
        job={job}
        blind={effectiveBlind}
        filters={filters}
        items={items}
        meta={meta}
        detail={detail}
        detailError={detailError}
      />
    );
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    if (error.status === 401) redirect("/sign-in");
    return (
      <Alert variant="error">
        {error.status === 404
          ? "This job or view is unavailable."
          : error.message}{" "}
        <Link
          prefetch={false}
          className={linkStyle}
          href={workspaceUrl({ tab: view })}
        >
          Open {view === "jobs" ? "jobs" : view} again
        </Link>
      </Alert>
    );
  }
}

export default async function RecruiterDashboard({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const account = await requireRole("recruiter");
  const raw = await searchParams;
  const { view, job, filters } = getWorkspaceQuery(raw);
  const blindReview =
    filters.blindReview === "true" || filters.blindReview === "false"
      ? filters.blindReview
      : undefined;
  return (
    <WorkspaceFrame
      company={account.recruiterProfile?.companyName}
      title={account.recruiterProfile?.title}
      view={view}
      job={job}
      blindReview={blindReview}
    >
      <Contents raw={raw} token={await getSessionToken()} />
    </WorkspaceFrame>
  );
}
