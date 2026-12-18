import {
  CandidateDiscoveryQuerySchema,
  IdSchema,
  JobPostingQuerySchema,
  PaginationQuerySchema,
} from "@devrank/contracts";

export const workspacePath = "/recruiter/dashboard";
export const tabs = ["jobs", "discovery", "pipeline", "calibration"] as const;
export type Tab = (typeof tabs)[number];
export const tabTitles: Record<Tab, string> = {
  jobs: "Jobs",
  discovery: "Discovery",
  pipeline: "Pipeline",
  calibration: "Calibration",
};

export type SearchParams = Record<string, string | string[] | undefined>;
export type Query = Record<string, string | number | boolean | undefined>;

export const searchString = (query: Query) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined || value === "" ? [] : [[key, String(value)]],
    ),
  ).toString();

export const workspaceUrl = (query: Query) => {
  const search = searchString(query);
  return search ? `${workspacePath}?${search}` : workspacePath;
};

const getString = (raw: SearchParams, key: string) => {
  const value = raw[key];
  return typeof value === "string" ? value.trim() || undefined : undefined;
};

const discoveryFields = [
  "includeExceptions",
  "targetRole",
  "experienceLevel",
  "search",
  "skills",
  "minScore",
  "minDataTrust",
  "readiness",
  "verifiedPlatform",
  "evidenceAvailable",
  "freshness",
  "blindReview",
  "sort",
] as const;

export function getWorkspaceQuery(raw: SearchParams) {
  const view = tabs.find((tab) => raw.tab === tab) ?? "jobs";
  const job = IdSchema.safeParse(raw.job).data;
  const candidate = IdSchema.safeParse(raw.candidate).data;
  const page =
    PaginationQuerySchema.shape.page
      .refine((n) => n <= 10000)
      .safeParse(raw.page).data ?? 1;
  const filters = Object.fromEntries(
    discoveryFields.map((key) => [key, getString(raw, key)]),
  );
  const discovery = CandidateDiscoveryQuerySchema.safeParse({
    ...filters,
    jobId: job,
    page,
    limit: 15,
  });
  const jobs = JobPostingQuerySchema.safeParse({
    search: getString(raw, "search"),
    status: getString(raw, "status"),
    page,
    limit: 12,
  });
  return {
    view,
    job,
    candidate,
    page,
    filters,
    discovery,
    jobs,
    invalidReference:
      (raw.job !== undefined && !job) ||
      (raw.candidate !== undefined && !candidate),
  };
}

export function discoveryParams(filters: Query, job?: string, page?: number) {
  return { ...filters, jobId: job, page, limit: 15 };
}

export const downloadUrl = (
  kind: "candidates" | "pipeline" | "resume",
  query: Query,
) => `/recruiter/downloads/${kind}?${searchString(query)}`;
