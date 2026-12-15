// @vitest-environment jsdom
import { Blob as NodeBlob } from "node:buffer";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  CandidateReportExportSchema,
  type CollectionStatusResponse,
  type PlatformAccount,
} from "@devrank/contracts";
import { readEvaluation, saveConsents } from "../onboarding/actions";
import { DashboardEvaluation } from "./DashboardEvaluation";
import { createScorecardLink, deleteScorecardLink } from "./actions";
import { ReportView } from "./ReportView";
import { ShareControls } from "./ShareControls";
import { githubFile } from "./score-format";
import { assessmentFixture, evaluationFixture } from "./report.fixture";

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
  verifyCrossLinks: vi.fn(),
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
    consents: [{ purpose: "scorecard_sharing", granted: true }],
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
  expect(container.querySelector("progress")?.value).toBe(30);
  expect(container.textContent).toContain("Collection activity");
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(refresh).toHaveBeenCalledOnce();
  expect(container.querySelector("progress")?.value).toBe(100);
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
