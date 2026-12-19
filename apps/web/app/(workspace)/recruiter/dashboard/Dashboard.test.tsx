// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  closeJob,
  compare,
  decide,
  saveJob,
  shortlist,
  updateEntry,
} from "./actions";
import { ToastRegion } from "../../../../components/ui/Toast";
import { CalibrationView } from "./Calibration";
import { DiscoveryView, Dossier } from "./Discovery";
import { EntryEditor } from "./EntryEditor";
import { JobEditor, JobsView } from "./Jobs";
import { PipelineView } from "./Pipeline";
import { discoveryParams, getWorkspaceQuery, searchString } from "./queries";
import {
  candidates,
  comparison,
  job,
  meta,
  pipelineEntry,
} from "./workspace.fixture";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("./actions", () => ({
  closeJob: vi.fn(),
  compare: vi.fn(),
  decide: vi.fn(),
  saveJob: vi.fn(),
  shortlist: vi.fn(),
  updateEntry: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const button = (name: string) =>
  [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === name,
  );
const field = <T extends Element>(name: string) =>
  container.querySelector<T>(`[name="${name}"]`)!;
async function click(name: string) {
  const target = button(name);
  if (!target) throw new Error(`Missing button ${name}`);
  await act(async () => {
    target.click();
  });
}

it("creates, edits and closes a listing using the shared job contract", async () => {
  vi.mocked(saveJob)
    .mockResolvedValueOnce({ data: job })
    .mockResolvedValueOnce({ data: { ...job, title: "Platform APIs" } });
  vi.mocked(closeJob).mockResolvedValue({ data: { ...job, status: "closed" } });
  await act(() => root.render(<JobEditor />));
  field<HTMLInputElement>("title").value = "Backend Engineer";
  field<HTMLTextAreaElement>("description").value = "Build reliable APIs.";
  field<HTMLSelectElement>("targetRole").value = "backend";
  field<HTMLInputElement>("minScore").value = "0";
  field<HTMLInputElement>("requiredSkills").value =
    "API development, Docker, Docker";
  await click("Create job");
  expect(saveJob).toHaveBeenCalledWith(
    null,
    expect.objectContaining({
      title: "Backend Engineer",
      minScore: 0,
      requiredSkills: ["API development", "Docker"],
      blindReview: true,
    }),
  );
  expect(container.textContent).toContain("Job created.");
  field<HTMLInputElement>("title").value = "Platform APIs";
  await click("Save changes");
  expect(saveJob).toHaveBeenCalledWith(
    job.id,
    expect.objectContaining({ title: "Platform APIs" }),
  );
  await click("Close listing");
  expect(closeJob).not.toHaveBeenCalled();
  await click("Confirm close");
  expect(closeJob).toHaveBeenCalledWith(job.id);
  expect(container.textContent).toContain("Job closed.");
  expect(button("Save changes")).toBeUndefined();
});

it("serializes recruiter filters and page context without forwarding workspace-only parameters", () => {
  const parsed = getWorkspaceQuery({
    tab: "discovery",
    job: job.id,
    candidate: "br_123",
    page: "3",
    search: "  Docker ",
    minScore: "0",
    blindReview: "false",
    skills: "Docker, React",
    sort: "trust",
    other: "unrelated",
  });
  expect(parsed.discovery.data).toMatchObject({
    jobId: job.id,
    page: 3,
    search: "Docker",
    minScore: 0,
    blindReview: false,
    skills: ["Docker", "React"],
    sort: "trust",
  });
  const api = searchString(
    discoveryParams(parsed.filters, parsed.job, parsed.page),
  );
  expect(Object.fromEntries(new URLSearchParams(api))).toEqual({
    jobId: job.id,
    page: "3",
    limit: "15",
    search: "Docker",
    minScore: "0",
    blindReview: "false",
    skills: "Docker, React",
    sort: "trust",
  });
  expect(getWorkspaceQuery({ minScore: "-10" }).discovery.success).toBe(false);
});

it("requests a job-scoped comparison and renders missing, unavailable and observed zero only after success", async () => {
  vi.mocked(compare)
    .mockResolvedValueOnce({
      status: 409,
      error: "Candidate assessments use incompatible scoring rules",
    })
    .mockResolvedValueOnce({ data: comparison });
  await act(() =>
    root.render(
      <>
        <ToastRegion />
        <DiscoveryView
          job={job}
          blind
          filters={{}}
          items={candidates}
          meta={meta}
        />
      </>,
    ),
  );
  expect(button("Compare selected")?.disabled).toBe(true);
  const choices = [
    ...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
  ];
  await act(() => choices[0].click());
  await act(() => choices[1].click());
  await click("Compare selected");
  expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(compare).toHaveBeenCalledWith({
    jobId: job.id,
    candidateIds: [
      candidates[0].candidateProfileId,
      candidates[1].candidateProfileId,
    ],
    blindReview: true,
  });
  expect(container.querySelector("[role=alert]")?.textContent).toContain(
    "incompatible scoring rules",
  );
  expect(
    container.querySelector('[aria-label="Side-by-side candidate comparison"]'),
  ).toBeNull();
  await click("Compare selected");
  const table = container.querySelector(
    '[aria-label="Side-by-side candidate comparison"]',
  );
  expect(table?.getAttribute("role")).toBe("region");
  expect(table?.getAttribute("tabindex")).toBe("0");
  expect(table?.previousElementSibling?.textContent).toContain("Scroll");
  expect(table?.querySelectorAll('th[scope="col"]')).toHaveLength(3);
  expect(table?.querySelector("table")?.classList.contains("min-w-96")).toBe(
    true,
  );
  for (const label of ["Missing", "Unavailable", "Observed zero", "Formula 2"])
    expect(table?.textContent).toContain(label);
  expect(container.textContent).toContain("Rules-based evidence highlights");
});

it("renders match strengths, evidence gaps, and trust alongside the existing detail", async () => {
  const item: (typeof candidates)[number] = {
    ...candidates[0],
    matchSummary: {
      strengths: [{ key: "apiProjects", weightedScore: 18.2 }],
      componentGaps: [
        { key: "databaseEvidence", kind: "missing" },
        { key: "frameworkRepos", kind: "partial" },
        { key: "githubActivity", kind: "zero" },
      ],
      missingPlatforms: ["leetcode"],
      platformShortfall: 1,
      repositoryShortfall: 2,
    },
    evidenceTrust: {
      provenance: ["fetched", "self_reported"],
      hasStaleEvidence: true,
      staleWarnings: [
        { kind: "platform", platform: "codeforces", thresholdDays: 14 },
        { kind: "deployment", thresholdDays: 7 },
      ],
      hasUnavailableEvidence: true,
      hasVerifiedDeploymentReachability: true,
    },
  };
  await act(() =>
    root.render(
      <DiscoveryView
        job={job}
        blind
        filters={{}}
        items={[
          item,
          candidates[1],
          {
            ...candidates[2],
            scoredAt: null,
            overallScore: null,
            readiness: null,
            dataTrustScore: null,
            assessmentWithheldReason:
              "Verify ownership and run a fresh evaluation.",
            topSkills: [],
            skillOverlap: { matched: [], missing: job.requiredSkills },
          },
        ]}
        meta={meta}
        detail={item}
      />,
    ),
  );
  const rows = container.querySelectorAll(
    '[aria-label="Matching candidates"] > li',
  );
  for (const text of [
    "API projects (+18.2 pts)",
    "Job skills supported by repository evidence",
    "API development",
    "Unconfirmed job skills Docker",
    "Unit testing",
    "Missing Database evidence",
    "Partial coverage Framework repositories",
    "Observed zero GitHub activity",
    "Missing platform evidence for LeetCode.",
    "Platform evidence shortfall of 1.",
    "Repository evidence shortfall of 2.",
    "Ready",
    "86%",
  ])
    expect(rows[0].textContent).toContain(text);
  expect(rows[1].textContent).not.toContain("confidence");
  expect(rows[2].textContent).toContain(
    "Verify ownership and run a fresh evaluation.",
  );
  expect(rows[2].textContent).toContain("No assessment yet.");
  expect(rows[2].textContent).not.toContain("Top score contributions");
  const labels = [
    ...container.querySelectorAll('[aria-label="Evidence labels"]'),
  ];
  expect(labels).toHaveLength(2);
  for (const group of labels) {
    for (const text of [
      "Fetched",
      "Self-reported",
      "Stale",
      "Unavailable",
      "Deployment reachability Verified",
      "Codeforces evidence is older than 14 days.",
      "A deployment check is older than 7 days.",
    ])
      expect(group.textContent).toContain(text);
  }
  const ownership = [
    ...container.querySelectorAll(
      '[aria-label="Account ownership at assessment time"]',
    ),
  ];
  expect(
    ownership.filter((group) =>
      group.textContent?.includes("GitHub, Codeforces Verified"),
    ),
  ).toHaveLength(2);
});

it("hides identity and contact details in blind dossiers and clears the view after revocation", async () => {
  vi.mocked(shortlist).mockResolvedValue({
    status: 404,
    error: "Candidate not found",
  });
  const data = {
    ...candidates[0],
    canViewContact: true,
    name: "Hidden Person",
    email: "hidden@example.test",
  };
  await act(() =>
    root.render(
      <Dossier
        candidate={data}
        job={job}
        returnUrl="/recruiter/dashboard?tab=discovery"
      />,
    ),
  );
  expect(container.textContent).not.toContain("Hidden Person");
  expect(container.querySelector("a[href^='mailto:']")).toBeNull();
  await click("Shortlist candidate");
  expect(shortlist).toHaveBeenCalledWith(job.id, {
    candidateProfileId: data.candidateProfileId,
    blindReview: true,
  });
  expect(container.textContent).toContain("Candidate not found");
  expect(container.textContent).not.toContain("Component scores");
});

it("uses the displayed stage on a decision and exposes authorized feedback and audit history", async () => {
  vi.mocked(decide).mockResolvedValue({
    data: {
      ...pipelineEntry,
      stage: "interview",
      canEditInterviewFeedback: true,
      availableStages: ["offer", "rejected"],
      history: [
        ...pipelineEntry.history,
        {
          from: "screening",
          to: "interview",
          at: pipelineEntry.updatedAt,
          decision: "interview",
        },
      ],
    },
  });
  await act(() =>
    root.render(
      <EntryEditor
        job={job}
        initial={pipelineEntry}
        returnUrl="/recruiter/dashboard?tab=pipeline"
      />,
    ),
  );
  expect(container.querySelector("[name=interviewFeedback]")).toBeNull();
  await click("Record interview decision");
  expect(decide).toHaveBeenCalledWith(pipelineEntry.candidateProfileId, {
    jobId: job.id,
    decision: "interview",
    blindReview: false,
    expectedStage: "screening",
    expectedUpdatedAt: pipelineEntry.updatedAt,
  });
  expect(container.textContent).toContain("Interview decision");
  expect(container.querySelector("[name=interviewFeedback]")).toBeTruthy();
  expect(refresh).toHaveBeenCalledOnce();
});

it("keeps blind pipeline changes free of private text and reports a stale stage", async () => {
  const entry = {
    ...pipelineEntry,
    blindReview: true,
    availableStages: ["rejected" as const],
  };
  vi.mocked(updateEntry).mockResolvedValue({
    status: 409,
    error: "Pipeline stage changed",
  });
  await act(() =>
    root.render(
      <EntryEditor
        job={job}
        initial={entry}
        returnUrl="/recruiter/dashboard?tab=pipeline"
      />,
    ),
  );
  expect(container.querySelector("[name=notes]")).toBeNull();
  expect(container.querySelector("a[href*='resume']")).toBeNull();
  expect(container.textContent).not.toContain(pipelineEntry.notes);
  expect(button("Record interview decision")).toBeUndefined();
  await click("Save private review");
  expect(updateEntry).toHaveBeenCalledWith(job.id, entry.candidateProfileId, {
    recruiterRating: 4,
    expectedStage: "screening",
    expectedUpdatedAt: pipelineEntry.updatedAt,
    blindReview: true,
  });
  expect(container.querySelector("[role=alert]")?.textContent).toContain(
    "Pipeline stage changed",
  );
});

it("keeps a draft in place when a competing tab changes the review", async () => {
  vi.mocked(updateEntry).mockResolvedValue({
    status: 409,
    error: "Review changed.",
  });
  await act(() =>
    root.render(
      <EntryEditor
        job={job}
        initial={pipelineEntry}
        returnUrl="/recruiter/dashboard"
      />,
    ),
  );
  const draft = container.querySelector<HTMLTextAreaElement>("[name=notes]")!;
  draft.value = "Draft from this tab";
  await click("Save private review");
  expect(
    container.querySelector<HTMLTextAreaElement>("[name=notes]")?.value,
  ).toBe("Draft from this tab");
  expect(container.textContent).toContain("before reloading");
  expect(refresh).not.toHaveBeenCalled();
});
it("shows calibration minimums and leaves suppressed metrics absent", async () => {
  await act(() =>
    root.render(
      <CalibrationView
        data={{
          minimumSampleSize: 5,
          status: "insufficient_sample",
          cohorts: [],
        }}
      />,
    ),
  );
  expect(container.textContent).toContain("at least 5 distinct");
  expect(container.textContent).toContain(
    "No cohorts meet the reporting threshold",
  );
  expect(container.querySelector("table")).toBeNull();
});

it("keeps filters and pagination when opening a listing or the focused creation form", async () => {
  await act(() =>
    root.render(
      <JobsView
        items={[job]}
        meta={{ ...meta, page: 2, totalPages: 3 }}
        query={{ tab: "jobs", status: "open", search: "Backend" }}
      />,
    ),
  );
  expect(container.querySelector("form [name=title]")).toBeNull();
  const links = [...container.querySelectorAll("a")];
  for (const [label, parameter, value] of [
    ["New job", "new", "1"],
    [job.title, "job", job.id],
  ]) {
    const link = links.find((element) => element.textContent?.trim() === label);
    const query = new URL(link!.href, "http://localhost").searchParams;
    expect(query.get(parameter)).toBe(value);
    expect(query.get("status")).toBe("open");
    expect(query.get("search")).toBe("Backend");
    expect(query.get("page")).toBe("2");
  }
});

it("focuses inline validation and keeps the job draft after a failed save", async () => {
  vi.mocked(saveJob).mockResolvedValue({
    status: 503,
    error: "Save unavailable",
  });
  await act(() => root.render(<JobEditor />));
  field<HTMLInputElement>("title").value = "   ";
  field<HTMLTextAreaElement>("description").value = "Build reliable APIs.";
  field<HTMLSelectElement>("targetRole").value = "backend";
  await click("Create job");
  expect(document.activeElement).toBe(field("title"));
  expect(field("title").getAttribute("aria-invalid")).toBe("true");
  expect(saveJob).not.toHaveBeenCalled();

  field<HTMLInputElement>("title").value = "Platform engineer";
  await click("Create job");
  expect(field<HTMLInputElement>("title").value).toBe("Platform engineer");
  expect(container.querySelector("[role=alert]")?.textContent).toContain(
    "Save unavailable",
  );
});

it("keeps identity out of blind comparison selectors, comparison output and pipeline actions", async () => {
  const sentinel = "Hidden Identity";
  const privateRows = candidates.map((candidate) => ({
    ...candidate,
    name: sentinel,
    email: "hidden@example.test",
  }));
  vi.mocked(compare).mockResolvedValue({
    data: {
      ...comparison,
      candidates: comparison.candidates.map((candidate) => ({
        ...candidate,
        name: sentinel,
      })),
    },
  });
  await act(() =>
    root.render(
      <DiscoveryView
        job={job}
        blind
        filters={{ search: "Docker", readiness: "Ready" }}
        items={privateRows}
        meta={meta}
      />,
    ),
  );
  const selected = [
    ...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
  ];
  await act(() => {
    selected[0].click();
  });
  await act(() => {
    selected[1].click();
  });
  await click("Compare selected");
  expect(container.querySelector("h2[tabindex='-1']")).toBe(
    document.activeElement,
  );
  expect(
    container.querySelector('[aria-label="Active filters"]')?.textContent,
  ).toContain("Readiness: Ready");
  expect(container.innerHTML).not.toContain(sentinel);
  expect(container.innerHTML).not.toContain("hidden@example.test");
  const blindEntry = {
    ...pipelineEntry,
    candidateProfileId: candidates[0].candidateProfileId,
    name: sentinel,
    blindReview: true,
    availableStages: [],
  };
  await act(() =>
    root.render(
      <PipelineView
        job={job}
        items={[blindEntry]}
        meta={{ ...meta, total: 1 }}
        blind
        candidate={blindEntry.candidateProfileId}
      />,
    ),
  );
  expect(
    container.querySelector('a[aria-label="Open review for Candidate 001934"]'),
  ).toBeTruthy();
  expect(container.querySelector("a[href*='resume']")).toBeNull();
  expect(container.innerHTML).not.toContain(sentinel);
  expect(container.innerHTML).not.toContain(pipelineEntry.notes);
});

it("carries explicit freshness through discovery queries and marks experimental readiness", async () => {
  const { filters, discovery } = getWorkspaceQuery({
    tab: "discovery",
    freshness: "unknown",
  });
  expect(discovery.data?.freshness).toBe("unknown");
  await act(() =>
    root.render(
      <DiscoveryView
        job={job}
        blind
        filters={filters}
        items={candidates}
        meta={meta}
      />,
    ),
  );
  expect(field<HTMLSelectElement>("freshness").value).toBe("unknown");
  expect(container.textContent).toContain("Readiness is experimental");
  expect(container.textContent).toContain("Evidence freshness unknown");
});
