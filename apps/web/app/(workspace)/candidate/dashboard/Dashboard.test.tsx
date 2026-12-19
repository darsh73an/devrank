// @vitest-environment jsdom
import { Blob as NodeBlob } from "node:buffer";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  CandidateReportExportSchema,
  type CollectionStatusResponse,
  type CandidateDashboardData,
  type PlatformAccount,
} from "@devrank/contracts";
import { readEvaluation, saveConsents } from "../onboarding/actions";
import { DashboardEvaluation } from "./DashboardEvaluation";
import { createScorecardLink, deleteScorecardLink } from "./actions";
import { ReportView } from "./ReportView";
import { ShareControls } from "./ShareControls";
import { ApiClientError, requestApi } from "../../../../lib/api";
import { AssessmentComparison, ScoreProgression } from "./EvaluationHistory";
import CandidateDashboard from "./page";
import DashboardLoading from "./loading";
import { recommendNextSteps } from "./recommendations";
import { githubFile } from "./score-format";
import { assessmentFixture, evaluationFixture } from "./report.fixture";

vi.mock("../../../../lib/session", () => ({
  requireRole: async () => ({
    name: "Sam Developer",
    candidateProfile: { targetRole: "backend" },
  }),
  getSessionToken: async () => "signed-in",
}));
vi.mock("../../../../lib/api", async (load) => ({
  ...(await load<typeof import("../../../../lib/api")>()),
  requestApi: vi.fn(),
}));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock("../onboarding/actions", () => ({
  readEvaluation: vi.fn(),
  saveConsents: vi.fn(),
  startEvaluation: vi.fn(),
  updateManualStats: vi.fn(),
  issueChallenge: vi.fn(),
  linkAccount: vi.fn(),
  unlinkAccount: vi.fn(),
  verifyAccount: vi.fn(),
  checkCrossLinks: vi.fn(),
}));
vi.mock("./actions", () => ({
  createScorecardLink: vi.fn(),
  deleteScorecardLink: vi.fn(),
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function click(label: string) {
  const match = [...container.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === label,
  );
  if (!match) throw new Error(`Missing ${label}`);
  await act(async () => {
    match.click();
  });
}

it("renders the stored result, measured zero and distinct coverage states with pinned citations", async () => {
  await act(() => root.render(<ReportView report={assessmentFixture} />));
  expect(container.textContent).toContain("67.5");
  expect(container.textContent).toContain("Observed zero");
  expect(container.textContent).toContain("Lower bound");
  expect(container.textContent).toContain("Missing");
  expect(container.textContent).toContain("Unavailable");
  expect(container.textContent).toContain("AI-generated");
  expect(container.textContent).toContain("Rules-based advisory");
  expect(container.textContent).toContain("Developer Score +7.5 points");
  expect(container.textContent).not.toContain("Data Trust 0 pp");
  const meters = container.querySelectorAll("meter");
  const zero = [...meters].find(
    (meter) => meter.getAttribute("aria-label") === "Testing and Docker",
  );
  expect(zero?.value).toBe(0);
  expect(
    container.querySelector('meter[aria-label="Database Evidence"]'),
  ).toBeNull();
  expect(
    container.querySelector(
      'a[href="/candidate/dashboard?role=backend&scoreId=prior"]',
    ),
  ).toBeTruthy();
  const href = `https://github.com/example/service/blob/${"a".repeat(40)}/src/routes%20users.ts`;
  expect(
    [...container.querySelectorAll("a")].filter((link) => link.href === href),
  ).toHaveLength(2);
  expect(
    githubFile("example/service", "a".repeat(40), "../private"),
  ).toBeUndefined();
});

it("downloads and copies the same versioned assessment with the report’s readiness explanation", async () => {
  vi.useFakeTimers();
  const exportedAt = "2026-12-07T12:00:00.000Z";
  vi.setSystemTime(new Date(exportedAt));
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("Blob", NodeBlob);
  const createObjectURL = vi.fn((_file: unknown) => "blob:report");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    },
  );
  const downloadClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.href).toBe("blob:report");
      expect(this.download).toBe("devrank-report.json");
    });
  try {
    const score = {
      ...assessmentFixture.latestScore!,
      scoringVersion: 2,
      scoringRuleVersion: 3,
    };
    const evidence: typeof assessmentFixture.evidence = {
      ...assessmentFixture.evidence,
      evidenceTrust: {
        provenance: ["fetched", "self_reported"],
        hasStaleEvidence: true,
        staleWarnings: [{ kind: "repository", thresholdDays: 90 }],
        hasUnavailableEvidence: false,
        hasVerifiedDeploymentReachability: true,
      },
      repositoryEvidences: assessmentFixture.evidence.repositoryEvidences.map(
        (repo) => ({
          ...repo,
          qualityFlags: [
            {
              kind: "trivial_implementation",
              files: repo.provenance!.files.map(({ path, blobSha }) => ({
                path,
                blobSha,
              })),
            },
          ],
        }),
      ),
    };
    await act(() =>
      root.render(
        <ReportView
          report={{ ...assessmentFixture, latestScore: score, evidence }}
          viewingHistory
        />,
      ),
    );
    await click("Download JSON");
    expect(downloadClick).toHaveBeenCalledOnce();
    const [[file]] = createObjectURL.mock.calls;
    expect(file).toBeInstanceOf(NodeBlob);
    expect((file as NodeBlob).type).toBe("application/json");
    const json = await (file as NodeBlob).text();
    await click("Copy JSON");
    expect(writeText).toHaveBeenCalledWith(json);
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Report copied as JSON.",
    );
    const parsed: unknown = JSON.parse(json);
    const data = CandidateReportExportSchema.parse(parsed);
    expect(parsed).toEqual(data);
    expect(data).toMatchObject({ schemaVersion: 1, exportedAt });
    expect(data.report.latestScore).toMatchObject({
      id: score.id,
      scoredAt: score.scoredAt,
      overallScore: 67.5,
      dataTrustScore: 0.75,
      scoringVersion: 2,
      scoringRuleVersion: 3,
      componentBreakdown: score.componentBreakdown,
    });
    expect(container.textContent).toContain(
      data.report.latestScore.readinessExplanation,
    );
    expect(data.report.evidence.evidenceTrust).toEqual(evidence.evidenceTrust);
    expect(data.report.evidence.repositoryEvidences).toEqual(
      evidence.repositoryEvidences,
    );
    expect(data.report.feedbackReport).toMatchObject({
      source: "openai",
      advisory: true,
      generatedAt: assessmentFixture.feedbackReport?.generatedAt,
      groundingCitations: assessmentFixture.feedbackReport?.groundingCitations,
    });
    expect(data.report.codeAnalysisReports[0]).toMatchObject({
      advisory: true,
    });
    expect(
      data.report.history.map(({ id, scoredAt }) => ({ id, scoredAt })),
    ).toEqual(
      assessmentFixture.history.map(({ id, scoredAt }) => ({ id, scoredAt })),
    );
    expect(json).not.toMatch(
      /"candidateProfileId"|"collectionRunId"|"modelVersion"/,
    );
    vi.advanceTimersByTime(1_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
  } finally {
    downloadClick.mockRestore();
  }
});

it("supports manual copying of legacy and insufficient snapshots and hides export without a score", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("Clipboard denied"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await act(() =>
    root.render(
      <ReportView report={{ ...assessmentFixture, latestScore: null }} />,
    ),
  );
  expect(container.textContent).not.toMatch(/Download JSON|Copy JSON/);

  const score = {
    ...assessmentFixture.latestScore!,
    id: "historical",
    overallScore: null,
    readiness: "Insufficient Data" as const,
    isInsufficientData: true,
    dataTrustScore: null,
  };
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          latestScore: score,
          feedbackReport: null,
          codeAnalysisReports: [],
        }}
        viewingHistory
      />,
    ),
  );
  await click("Copy JSON");
  const field = container.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Report JSON"]',
  )!;
  expect(field.readOnly).toBe(true);
  const { report } = CandidateReportExportSchema.parse(JSON.parse(field.value));
  expect(report.latestScore).toMatchObject({
    id: "historical",
    scoringVersion: null,
    scoringRuleVersion: null,
    overallScore: null,
    dataTrustScore: null,
    readiness: "Insufficient Data",
  });
  expect(report.feedbackReport).toBeNull();
  expect(report.codeAnalysisReports).toEqual([]);
});

it("shows previous scores and component changes, and plots only compatible evaluations", async () => {
  const [selected, prior] = assessmentFixture.history;
  const difference = {
    ...assessmentFixture.difference!,
    components: [
      {
        key: "apiProjects",
        previousAvailable: true,
        currentAvailable: true,
        rawScoreDelta: 5,
        weightedScoreDelta: -1.5,
        effectiveWeightDelta: 0,
      },
      {
        key: "databaseEvidence",
        previousAvailable: true,
        currentAvailable: false,
        rawScoreDelta: null,
        weightedScoreDelta: null,
        effectiveWeightDelta: 0,
      },
    ],
  };
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          history: [
            { ...selected, comparison: { status: "selected" } },
            {
              ...prior,
              id: "insufficient",
              overallScore: null,
              readiness: "Insufficient Data",
              isInsufficientData: true,
              scoredAt: "2026-11-27T12:00:00.000Z",
              comparison: { status: "insufficient_data" },
            },
            {
              ...prior,
              id: "incompatible",
              overallScore: 95,
              readiness: "Ready",
              scoredAt: "2026-11-25T12:00:00.000Z",
              comparison: { status: "incompatible" },
            },
            { ...prior, comparison: { status: "comparable", difference } },
            {
              ...prior,
              id: "legacy",
              overallScore: 40,
              scoredAt: "2026-11-18T12:00:00.000Z",
              comparison: { status: "unknown_configuration" },
            },
          ],
        }}
        viewingHistory
      />,
    ),
  );
  const history = [...container.querySelectorAll("section")].find((section) =>
    section.querySelector("h2")?.textContent?.includes("Evaluation history"),
  )!;
  expect(history.textContent).toContain("95 / 100");
  expect(history.textContent).toContain("Ready");
  expect(history.textContent).toContain("Score withheld");
  expect(history.textContent).toContain("Insufficient Data");
  expect(history.textContent).toContain(
    "Incompatible with selected assessment",
  );
  expect(history.textContent).toContain("scoring metadata unavailable");
  expect(
    history
      .querySelector('a[aria-current="page"] time')
      ?.getAttribute("datetime"),
  ).toBe(selected.scoredAt);
  const details = history.querySelector("details")!;
  expect(details.querySelector("summary")?.textContent).toContain(
    "Change to selected · +7.5 points",
  );
  await act(() => details.querySelector("summary")?.click());
  expect(details.open).toBe(true);
  expect(details.textContent).toContain("API Projects");
  expect(details.textContent).toContain("+5 raw points · -1.5 weighted points");
  expect(details.textContent).toContain("Evidence became unavailable");
  const points = [...history.querySelectorAll("figure li")];
  expect(
    points.map((point) =>
      point.querySelector("[aria-hidden]")?.getAttribute("style"),
    ),
  ).toEqual(["height: 60%;", "height: 67.5%;"]);
  expect(points[0].textContent).toContain("60 / 100");
});

it("omits the trend for a single evaluation and renders legacy history rows", async () => {
  await act(() => root.render(<ReportView report={assessmentFixture} />));
  expect(container.textContent).toContain("60 / 100");
  expect(container.textContent).not.toContain("Compatible score trend");

  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          history: [assessmentFixture.history[0]],
          difference: null,
        }}
      />,
    ),
  );
  expect(container.textContent).toContain(
    "No earlier evaluations for this role.",
  );
  expect(container.textContent).not.toContain("Compatible score trend");
});

it("explains component points, evidence gaps, readiness and the trust denominator", async () => {
  await act(() => root.render(<ReportView report={assessmentFixture} />));
  const row = (key: string) =>
    container.querySelector(`#component-${key}`)?.textContent;
  expect(row("apiProjects")).toContain("scanned API routes");
  expect(row("apiProjects")).toContain(
    "Role weight 48% · Effective weight 54.4% · 48.96 weighted points",
  );
  expect(row("projectDepth")).toContain("18.54 weighted points");
  expect(row("databaseEvidence")).toContain(
    "Role weight 15% · Effective weight 15% · 0 weighted points",
  );
  expect(row("databaseEvidence")).toContain(
    "role weight is reserved with no points earned",
  );
  expect(row("githubActivity")).toContain(
    "Role weight 10% · Effective weight 0% · 0 weighted points",
  );
  expect(row("githubActivity")).toContain(
    "redistributed across observed components",
  );
  expect(row("testingAndDocker")).toContain("Observed zero");
  const strongest = [...container.querySelectorAll("li[id^='component-']")]
    .filter((item) => item.textContent?.includes("Top contribution"))
    .map(({ id }) => id);
  expect(strongest).toEqual([
    "component-apiProjects",
    "component-projectDepth",
  ]);
  expect(container.textContent).toContain("met the Trainable cutoff of 50");
  expect(container.textContent).toContain("below the Ready cutoff of 75");
  expect(container.textContent).toContain(
    "Required evidence gaps blocked Ready",
  );
  expect(container.textContent).toContain("3 of 4 counted source observations");
  expect(container.textContent).toContain(
    "2 fetched, 1 deployment, 1 self-reported",
  );
  expect(container.textContent).toContain(
    "An HTTP failure can count as a deployment observation",
  );
  expect(container.textContent).toContain(
    "Skill, evidence completeness, and freshness",
  );
  expect(container.querySelector('a[href="#evidence-coverage"]')).toBeTruthy();
});

it("ranks contributions by weighted points when raw scores rank differently", async () => {
  const score = assessmentFixture.latestScore!;
  const [api, depth, , , testing] = score.componentBreakdown;
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          latestScore: {
            ...score,
            componentBreakdown: [
              { ...testing, rawScore: 100, weightedScore: 3.4 },
              api,
              depth,
            ],
          },
        }}
      />,
    ),
  );
  expect(
    container.querySelector("#component-testingAndDocker")?.textContent,
  ).not.toContain("Top contribution");
  expect(
    container.querySelector("#component-apiProjects")?.textContent,
  ).toContain("Top contribution");
  expect(
    container.querySelector("#component-projectDepth")?.textContent,
  ).toContain("Top contribution");
});

it.each([
  [
    "Ready",
    75,
    "met the Ready cutoff of 75 and all required components had observed evidence",
  ],
  ["Trainable", 75, "Required evidence gaps blocked Ready"],
  ["Needs Growth", 49.99, "below the Trainable cutoff of 50"],
] as const)(
  "explains %s at a score of %s",
  async (readiness, overallScore, reason) => {
    const score = assessmentFixture.latestScore!;
    const gap = readiness === "Trainable";
    await act(() =>
      root.render(
        <ReportView
          report={{
            ...assessmentFixture,
            latestScore: {
              ...score,
              overallScore,
              readiness,
              componentBreakdown: gap ? score.componentBreakdown : [],
            },
            evidence: {
              ...assessmentFixture.evidence,
              missingRequiredComponents: gap ? ["databaseEvidence"] : [],
            },
          }}
        />,
      ),
    );
    expect(container.textContent).toContain(reason);
    if (gap)
      expect(container.textContent).not.toContain("below the Ready cutoff");
  },
);

it("explains historical snapshots using available data", async () => {
  const score = assessmentFixture.latestScore!;
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          latestScore: {
            ...score,
            readiness: "Needs Growth",
            overallScore: 30,
            explanation: { readyThreshold: 75 },
          },
        }}
      />,
    ),
  );
  expect(container.textContent).toContain("below the role’s Trainable cutoff");
  expect(container.textContent).toContain(
    "Source counts are unavailable for this snapshot",
  );
});

it("shows stale warnings and preserves the report and drawer provenance labels", async () => {
  const { evidence } = assessmentFixture;
  const platform = {
    kind: "platform",
    platform: "github",
    thresholdDays: 30,
  } as const;
  const repository = { kind: "repository", thresholdDays: 90 } as const;
  const deployment = { kind: "deployment", thresholdDays: 7 } as const;
  const unavailable = {
    ...evidence.deploymentVerifications[0],
    id: "unavailable",
    url: "https://unavailable.example.test",
    status: "unavailable",
    httpStatus: null,
    verifiedAt: null,
    evidenceTrust: { provenance: null, freshness: null },
  } as const;
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          evidence: {
            ...evidence,
            verifiedOwnershipPlatforms: ["leetcode"],
            evidenceTrust: {
              provenance: ["fetched", "self_reported"],
              hasStaleEvidence: true,
              staleWarnings: [platform, repository, deployment],
              hasUnavailableEvidence: true,
              hasVerifiedDeploymentReachability: true,
            },
            platformSnapshots: [
              {
                ...evidence.platformSnapshots[0],
                evidenceTrust: {
                  provenance: "fetched",
                  freshness: "stale",
                  staleWarning: platform,
                },
              },
              {
                ...evidence.platformSnapshots[0],
                id: "undated",
                platform: "codeforces",
                fetchedAt: null,
                evidenceTrust: { provenance: "fetched", freshness: null },
              },
            ],
            repositoryEvidences: [
              {
                ...evidence.repositoryEvidences[0],
                evidenceTrust: {
                  provenance: "fetched",
                  freshness: "stale",
                  staleWarning: repository,
                },
              },
            ],
            deploymentVerifications: [
              {
                ...evidence.deploymentVerifications[0],
                evidenceTrust: {
                  provenance: "fetched",
                  freshness: "stale",
                  staleWarning: deployment,
                },
              },
              unavailable,
            ],
          },
        }}
      />,
    ),
  );
  const overview = container.querySelector('[aria-label="Evidence labels"]');
  for (const label of [
    "Fetched",
    "Self-reported",
    "Stale",
    "Unavailable",
    "Verified",
  ])
    expect(overview?.textContent).toContain(label);
  expect(overview?.textContent).toContain(
    "GitHub evidence is older than 30 days.",
  );
  expect(overview?.textContent).toContain(
    "Some repository evidence is older than 90 days.",
  );
  expect(overview?.textContent).toContain(
    "A deployment check is older than 7 days.",
  );
  const drawer = container.querySelector("dialog")!;
  drawer.showModal = () => {
    drawer.open = true;
  };
  await click("Inspect evidence");
  expect(drawer.open).toBe(true);
  const [github, codeforces, leetcode] = drawer.querySelectorAll("article");
  expect(github.textContent).toMatch(/Fetched.*Stale/);
  expect(github.textContent).toContain("This evidence is older than 30 days.");
  expect(codeforces.textContent).not.toContain("older than");
  expect(codeforces.querySelector("time")).toBeNull();
  expect(leetcode.textContent).toContain("Self-reported");
  expect(leetcode.textContent).not.toContain("Verified");
  expect(
    drawer.querySelector('[aria-label="Account ownership at assessment time"]')
      ?.textContent,
  ).toMatch(/LeetCode.*Verified/);
  expect(drawer.textContent).toContain("Reachability Verified");
  expect(drawer.querySelector("summary")?.textContent).toContain(
    "This evidence is older than 90 days.",
  );
  expect(drawer.textContent).toContain("This evidence is older than 7 days.");
  expect(drawer.textContent).toMatch(/unavailable.example.test.*Unavailable/i);
});

it("shows pinned quality evidence, exclusions and the stored scoring effect", async () => {
  const evidence = assessmentFixture.evidence;
  const repository = evidence.repositoryEvidences[0];
  const commitSha = "a".repeat(40);
  const files = [{ path: "src/demo.ts", blobSha: "b".repeat(40) }];
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          evidence: {
            ...evidence,
            repositoryEvidences: [
              {
                ...repository,
                qualityFlags: [{ kind: "trivial_implementation", files }],
              },
            ],
            repositoryQualityExclusions: [
              {
                repoFullName: "fixture/starter",
                reason: "starter_template",
                provenance: { commitSha, files },
              },
              {
                repoFullName: "fixture/copy",
                reason: "duplicate_tree",
                duplicateOf: repository.repoFullName,
                provenance: { commitSha, treeSha: "c".repeat(40) },
              },
            ],
          },
        }}
      />,
    ),
  );
  const drawer = container.querySelector("dialog")!;
  expect(drawer.textContent).toContain("Trivial implementation");
  expect(drawer.textContent).toContain("at most 10 points");
  expect(drawer.textContent).toContain("Starter-only repository");
  expect(drawer.textContent).toContain(
    `Exact duplicate Git tree of ${repository.repoFullName}`,
  );
  expect(
    drawer.querySelector(
      `a[href="https://github.com/fixture/starter/blob/${commitSha}/src/demo.ts"]`,
    ),
  ).not.toBeNull();
});

it("keeps unavailable score and trust out of numerical meters and labels absent feedback", async () => {
  const score = assessmentFixture.latestScore!;
  await act(() =>
    root.render(
      <ReportView
        report={{
          ...assessmentFixture,
          latestScore: {
            ...score,
            overallScore: null,
            dataTrustScore: null,
            readiness: "Insufficient Data",
            isInsufficientData: true,
          },
          feedbackReport: null,
          difference: null,
          evidence: {
            ...assessmentFixture.evidence,
            missingPlatforms: ["github"],
            repositoryShortfall: 1,
          },
        }}
      />,
    ),
  );
  expect(container.textContent).toContain("Insufficient Data");
  expect(container.textContent).toContain(
    "fell short of the role’s platform or repository requirements",
  );
  expect(container.textContent).toContain(
    "Qualifying repositories still needed · 1",
  );
  expect(container.textContent).not.toContain("Top contribution");
  expect(container.textContent).not.toContain("48.96 weighted points");
  expect(container.textContent).toContain("No trust ratio is available");
  expect(container.textContent).toContain("Advisory feedback is unavailable");
  expect(
    container.querySelector('meter[aria-label="Developer Score"]'),
  ).toBeNull();
  expect(
    container.querySelector('meter[aria-label="Data Trust Score"]'),
  ).toBeNull();
});

it("pins the chosen snapshot, keeps the bearer URL in the current view, and revokes the link", async () => {
  const token = "a".repeat(43);
  vi.mocked(createScorecardLink).mockResolvedValue({
    data: {
      token,
      path: `/api/v1/public/scorecards/${token}`,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  });
  vi.mocked(deleteScorecardLink).mockResolvedValue({ data: true });
  await act(() =>
    root.render(
      <ShareControls
        scoreId="prior"
        allowed
        initialStatus={{ activeLink: null }}
      />,
    ),
  );
  await click("Create link");
  expect(createScorecardLink).toHaveBeenCalledWith({ scoreId: "prior" });
  expect(container.querySelector("input")?.value).toBe(
    `${window.location.origin}/scorecards/${token}`,
  );
  expect(container.textContent).toContain("Sharing this snapshot");
  await click("Revoke link");
  await click("Confirm");
  expect(deleteScorecardLink).toHaveBeenCalledOnce();
  expect(container.querySelector("input")).toBeNull();
  expect(container.textContent).toContain("No active link");
});

it("starts with independent sharing consent and grants permission without publishing", async () => {
  vi.mocked(saveConsents).mockResolvedValue({
    data: {
      candidateProfileId: "candidate",
      policyVersion: "1.0.0",
      records: [],
      permissions: {
        scorecard_sharing: true,
        recruiter_discovery: false,
        recruiter_outreach: false,
        resume_sharing: false,
        data_collection: false,
        contact_sharing: false,
      },
    },
  });
  await act(() =>
    root.render(
      <ShareControls
        scoreId="prior"
        allowed={false}
        initialStatus={{ activeLink: null }}
      />,
    ),
  );
  expect(container.textContent).not.toContain("Create link");
  await click("Enable public sharing");
  expect(saveConsents).toHaveBeenCalledWith({
    consents: [
      { purpose: "scorecard_sharing", granted: true, policyVersion: "1.0.0" },
    ],
  });
  expect(container.textContent).toContain("Create link");
  expect(createScorecardLink).not.toHaveBeenCalled();
});

it("polls the active run, refreshes the stored report on completion and prompts for manual fallback", async () => {
  vi.useFakeTimers();
  const date = evaluationFixture.latestRun.createdAt;
  const state: CollectionStatusResponse = {
    ...evaluationFixture,
    logs: [...evaluationFixture.logs],
    manualFallbackPlatforms: [],
  };
  const account: PlatformAccount = {
    id: "platform",
    candidateProfileId: "candidate",
    platform: "leetcode",
    collectionMethod: "auto_fetched",
    handle: "candidate",
    profileUrl: null,
    isVerified: false,
    verificationToken: null,
    verificationExpiresAt: null,
    verifiedAt: null,
    manualStats: null,
    lastSyncedAt: null,
    createdAt: date,
    updatedAt: date,
  };
  vi.mocked(readEvaluation).mockResolvedValue({
    data: {
      ...state,
      collectionStatus: "done",
      progressPercentage: 100,
      manualFallbackPlatforms: ["leetcode"],
      latestRun: { ...evaluationFixture.latestRun, status: "done" },
    },
  });
  await act(() =>
    root.render(
      <DashboardEvaluation initial={state} accounts={[account]} consent />,
    ),
  );
  expect(
    container.querySelector('[aria-current="step"]')?.textContent,
  ).toContain("Platform data collection");
  expect(container.textContent).toContain("You can leave this page");
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(refresh).toHaveBeenCalledOnce();
  expect(container.textContent).toContain("CompletionReached");
  expect(container.textContent).toContain("Add LeetCode stats");
  expect(container.textContent).toContain("Start a new evaluation");
});

it("stops polling after an expired session and offers sign-in", async () => {
  vi.useFakeTimers();
  const state: CollectionStatusResponse = {
    ...evaluationFixture,
    logs: [...evaluationFixture.logs],
    manualFallbackPlatforms: [],
  };
  vi.mocked(readEvaluation).mockResolvedValue({
    status: 401,
    error: "Your session expired.",
  });
  await act(() =>
    root.render(<DashboardEvaluation initial={state} accounts={[]} consent />),
  );
  await act(() => vi.advanceTimersByTimeAsync(12000));
  expect(readEvaluation).toHaveBeenCalledOnce();
  expect(container.querySelector('a[href="/sign-in"]')?.textContent).toBe(
    "Sign in",
  );
});

const contextFixture: CandidateDashboardData = {
  profile: {
    headline: "Backend engineer",
    completeness: {
      percentage: 86,
      missingSections: ["skills"],
      completedSections: [
        "headline",
        "bio",
        "location",
        "background",
        "links",
        "availability",
      ],
      recommendations: [
        {
          section: "skills",
          message: "Add a technical skill you can discuss.",
        },
      ],
    },
  },
  activity: [
    {
      id: "event",
      at: "2026-12-04T15:00:00Z",
      kind: "platform_disconnected",
      platform: "codeforces",
    },
  ],
  observations: [
    {
      platform: "github",
      handle: "sam-dev",
      fetchedAt: "2026-11-30T10:00:00Z",
      metrics: { publicRepositoryCount: 0 },
    },
  ],
};

const github: PlatformAccount = {
  id: "github",
  candidateProfileId: "candidate",
  platform: "github",
  handle: "sam-dev",
  collectionMethod: "auto_fetched",
  profileUrl: null,
  isVerified: false,
  verifiedAt: null,
  verificationToken: null,
  verificationExpiresAt: null,
  lastSyncedAt: null,
  manualStats: { problemsSolved: 10 },
  createdAt: "2026-11-05T10:00:00Z",
  updatedAt: "2026-11-05T10:00:00Z",
};

it("renders the dashboard in priority order using the signed-in candidate's data", async () => {
  vi.mocked(requestApi).mockImplementation(async (path) => {
    if (path.startsWith("/api/v1/report")) return assessmentFixture;
    if (path.endsWith("/status")) return evaluationFixture;
    if (path.endsWith("/platforms")) return [github];
    if (path.endsWith("/consents"))
      return { permissions: { data_collection: true } };
    if (path.endsWith("/dashboard")) return contextFixture;
    if (path.endsWith("/share")) return { activeLink: null };
    throw new Error("Unexpected API call " + path);
  });
  const view = await CandidateDashboard({ searchParams: Promise.resolve({}) });
  await act(() => root.render(view));
  expect(container.querySelector("h1")?.textContent).toBe(
    "Welcome, Sam Developer",
  );
  expect(container.textContent).toContain("Backend engineer");
  expect(
    container.querySelector<HTMLMeterElement>("#profile-completeness")?.value,
  ).toBe(86);
  const headings = [...container.querySelectorAll("h2")].map(
    ({ textContent }) => textContent?.trim(),
  );
  const ordered = [
    "Assessment overview",
    "Recommended next steps",
    "Score progression",
    "Connected platforms",
    "Recent activity",
    "Detailed assessment breakdown",
  ];
  expect(headings.filter((heading) => ordered.includes(heading ?? ""))).toEqual(
    ordered,
  );
  expect(container.textContent).toContain("Platform-fetched · 0 public repos");
  expect(container.textContent).toContain("Self-reported · 10 solved");
  expect(
    container.querySelector('time[datetime="2026-11-30T10:00:00Z"]'),
  ).toBeTruthy();
  expect(container.textContent).toContain("Codeforces · Platform disconnected");
  expect(
    container.querySelector(
      'a[href^="/candidate/dashboard/assessment.pdf?scoreId=score"]',
    ),
  ).toBeTruthy();
});

it("lets candidates open a running evaluation without hunting through their last result", async () => {
  vi.mocked(requestApi).mockImplementation(async (path) => {
    if (path.startsWith("/api/v1/report")) return assessmentFixture;
    if (path.endsWith("/status")) return evaluationFixture;
    if (path.endsWith("/platforms")) return [github];
    if (path.endsWith("/consents"))
      return { permissions: { data_collection: true } };
    if (path.endsWith("/dashboard")) return contextFixture;
    return { activeLink: null };
  });
  const view = await CandidateDashboard({ searchParams: Promise.resolve({}) });
  await act(() => root.render(view));
  const primary = container.querySelector(".page-toolbar a");
  expect(primary?.textContent).toContain("View evaluation progress");
  expect(primary?.getAttribute("href")).toBe("#evaluation");
  expect(container.querySelector("progress")?.value).toBe(30);
});

it("prioritizes real blockers and links actions to their existing workflows", () => {
  const items = recommendNextSteps({
    context: contextFixture,
    report: assessmentFixture,
    accounts: [github],
    setupPending: true,
  });
  expect(items[0]).toMatchObject({
    title: "Finish evaluation setup",
    href: "/candidate/onboarding",
  });
  expect(items.map(({ title }) => title)).toEqual(
    expect.arrayContaining([
      "Fill required evidence gaps",
      "Reconnect Codeforces",
      "Verify linked developer accounts",
      "Complete your professional profile",
      "Improve Testing and Docker",
      "Review advisory feedback",
    ]),
  );
  expect(
    items.find(({ title }) => title === "Reconnect Codeforces")?.href,
  ).toBe("/settings/connected-accounts");
  expect(recommendNextSteps({ setupPending: false })).toEqual([]);
});

it("shows comparison dates, readiness and coverage from the compatible baseline", async () => {
  const current = assessmentFixture.latestScore!;
  const prior = {
    ...assessmentFixture.history[1],
    readiness: "Needs Growth" as const,
    scoringVersion: 1,
  };
  const difference = {
    ...assessmentFixture.difference!,
    components: [
      {
        key: "apiProjects",
        previousAvailable: false,
        currentAvailable: true,
        rawScoreDelta: null,
        weightedScoreDelta: null,
        effectiveWeightDelta: 0,
      },
    ],
  };
  const report = {
    ...assessmentFixture,
    comparisonBaseline: prior,
    difference,
    history: [
      { ...current, comparison: { status: "selected" as const } },
      { ...prior, comparison: { status: "comparable" as const, difference } },
      {
        ...prior,
        id: "incompatible",
        scoringVersion: 2,
        comparison: { status: "incompatible" as const },
      },
    ],
  };
  await act(() =>
    root.render(
      <>
        <AssessmentComparison report={report} />
        <ScoreProgression report={report} role="backend" />
      </>,
    ),
  );
  expect(container.textContent).toContain("Needs Growth → Trainable");
  expect(container.textContent).toContain("0 → 1 of 1");
  expect(container.textContent).toContain("Evidence gained");
  expect(container.textContent).toContain("Scoring v2");
  expect(container.querySelectorAll("figure li")).toHaveLength(2);
  const point = container.querySelector<HTMLAnchorElement>("figure a")!;
  await act(() => point.focus());
  expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(
    "60 / 100",
  );
  await act(() =>
    window.document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape" }),
    ),
  );
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
});

it("provides meaningful loading, empty, insufficient and recoverable assessment failure states", async () => {
  await act(() => root.render(<DashboardLoading />));
  expect(container.querySelector('[aria-busy="true"]')?.textContent).toContain(
    "Loading",
  );
  const renderDashboard = async () => {
    const view = await CandidateDashboard({
      searchParams: Promise.resolve({}),
    });
    await act(() => root.render(view));
  };
  vi.mocked(requestApi).mockRejectedValue(new ApiClientError(503, "temporary"));
  await renderDashboard();
  expect(container.textContent).toContain(
    "The assessment report is temporarily unavailable.",
  );
  expect(
    container.querySelector('a[href="/candidate/dashboard?role=backend"]')
      ?.textContent,
  ).toBe("Open latest assessment");
  vi.mocked(requestApi).mockImplementation(async (path) => {
    if (path.startsWith("/api/v1/report"))
      return { ...assessmentFixture, latestScore: null, history: [] };
    if (path.endsWith("/platforms")) return [];
    if (path.endsWith("/dashboard")) return { ...contextFixture, activity: [] };
    throw new ApiClientError(503, "temporary");
  });
  await renderDashboard();
  expect(container.textContent).toContain(
    "No scored evaluations for this role yet",
  );
  expect(container.textContent).toContain("No account activity recorded yet");
  expect(container.querySelector('a[href*="assessment.pdf"]')).toBeNull();
  await act(() =>
    root.render(
      <AssessmentComparison
        report={{
          ...assessmentFixture,
          difference: null,
          latestScore: {
            ...assessmentFixture.latestScore!,
            isInsufficientData: true,
            overallScore: null,
          },
        }}
      />,
    ),
  );
  expect(container.textContent).toContain(
    "insufficient evidence for a score comparison",
  );
});

it("recovers from a failed status request and shows the last recorded checkpoint on worker failure", async () => {
  vi.useFakeTimers();
  const initial: CollectionStatusResponse = {
    ...evaluationFixture,
    logs: [...evaluationFixture.logs],
    manualFallbackPlatforms: [],
  };
  const failed: CollectionStatusResponse = {
    ...initial,
    collectionStatus: "failed",
    latestRun: {
      ...initial.latestRun!,
      status: "failed",
      errorMessage: "worker_error",
    },
  };
  vi.mocked(readEvaluation)
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ data: failed });
  await act(() =>
    root.render(
      <DashboardEvaluation initial={initial} accounts={[]} consent />,
    ),
  );
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(container.textContent).toContain("Retrying");
  await click("Retry status");
  expect(container.textContent).toContain("Evaluation failed");
  expect(container.textContent).toContain("Last reached");
  expect(container.querySelector('[aria-current="step"]')).toBeNull();
  expect(refresh).toHaveBeenCalledOnce();
});

it("separates supported contributions and freshness from private exploration", async () => {
  const supportedScore = {
    ...assessmentFixture.latestScore!,
    scoringVersion: 3,
    scoringRuleVersion: 1,
    overallScore: 62,
    freshness: "stale" as const,
  };
  await act(() =>
    root.render(
      <ReportView
        section="overview"
        report={{
          ...assessmentFixture,
          supportedScore,
          newerPrivateScoreId: "newer",
        }}
      />,
    ),
  );
  expect(container.textContent).toContain("Private exploratory assessment");
  expect(container.textContent).toContain("Supported score for sharing · 62");
  expect(container.textContent).toContain(
    "Experimental readiness · Evidence freshness stale",
  );
  expect(container.textContent).toContain("Supported contributions");
  expect(container.querySelector("a[href*='scoreId=newer']")).toBeTruthy();
});

it("previews only supported data and explains a withheld numeric result", async () => {
  const supported = {
    verifiedOwnershipPlatforms: ["github" as const],
    ...assessmentFixture.latestScore!,
    overallScore: null,
    readiness: "Insufficient Data" as const,
  };
  await act(() =>
    root.render(
      <ShareControls
        scoreId="score"
        supportedScore={supported}
        allowed
        initialStatus={{ activeLink: null }}
      />,
    ),
  );
  const preview = container.querySelector("details")!;
  expect(preview.textContent).toContain("unavailable score");
  expect(preview.textContent).toContain("GitHub");
  expect(preview.textContent).not.toContain("67.5");
  expect(createScorecardLink).not.toHaveBeenCalled();
});
