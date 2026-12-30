// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConsentPermissionsMapSchema,
  platformCapabilities,
  type PlatformAccount,
} from "@devrank/contracts";
import * as actions from "./actions";
import { Wizard } from "./Wizard";

vi.mock("./actions", () => ({
  updateProfile: vi.fn(),
  linkAccount: vi.fn(),
  unlinkAccount: vi.fn(),
  issueChallenge: vi.fn(),
  verifyAccount: vi.fn(),
  checkCrossLinks: vi.fn(),
  updateManualStats: vi.fn(),
  uploadResume: vi.fn(),
  removeResume: vi.fn(),
  saveConsents: vi.fn(),
  startEvaluation: vi.fn(),
  readEvaluation: vi.fn(),
}));

const timestamp = "2026-11-29T12:00:00.000Z";
const account: PlatformAccount = {
  id: "account",
  candidateProfileId: "profile",
  platform: "leetcode",
  collectionMethod: "manual_entry",
  handle: "developer",
  profileUrl: null,
  isVerified: false,
  verificationToken: null,
  verificationExpiresAt: null,
  verifiedAt: null,
  manualStats: null,
  lastSyncedAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};
let props: ComponentProps<typeof Wizard>;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  props = {
    profile: {
      id: "profile",
      userId: "user",
      targetRole: null,
      onboardingStep: "role",
      experienceLevel: null,
      location: null,
      bio: null,
      portfolioUrl: null,
      deploymentUrls: [],
      collectionStatus: "pending",
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    accounts: [],
    consents: {
      candidateProfileId: "profile",
      policyVersion: "1.0.0",
      permissions: ConsentPermissionsMapSchema.parse({
        data_collection: false,
        recruiter_discovery: false,
        recruiter_outreach: false,
        contact_sharing: false,
        scorecard_sharing: false,
        resume_sharing: false,
      }),
      records: [],
    },
    resume: { hasResume: false, maxBytes: 512 },
    evaluation: {
      candidateProfileId: "profile",
      collectionStatus: "pending",
      latestRun: null,
      logs: [],
      progressPercentage: 0,
      manualFallbackPlatforms: [],
    },
  };
  vi.mocked(actions.readEvaluation).mockImplementation(async () => ({
    data: props.evaluation,
  }));
  vi.mocked(actions.updateProfile).mockImplementation(async (input) => {
    props.profile = { ...props.profile, ...input };
    return { data: props.profile };
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = () => act(() => root.render(<Wizard {...props} />));
const heading = () => container.querySelector("h2")?.textContent;

function button(label: string) {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      (element.getAttribute("aria-label") ?? element.textContent?.trim()) ===
      label,
  );
  if (!match) throw new Error(`Missing button ${label}`);
  return match;
}

const click = (label: string) =>
  act(async () => {
    button(label).click();
  });
function field(name: string) {
  const input = container.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (!input) throw new Error(`Missing field ${name}`);
  return input;
}
async function reopen() {
  await act(() => root.unmount());
  root = createRoot(container);
  await render();
}

describe("candidate evaluation setup", () => {
  const scanning = {
    id: "previous",
    candidateProfileId: "profile",
    status: "scanning" as const,
    triggeredBy: null,
    startedAt: timestamp,
    completedAt: null,
    errorMessage: null,
    metadata: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  it.each(["done", "failed"] as const)(
    "refreshes a cached 50%% scan on entry and starts fresh after a %s run",
    async (status) => {
      props.profile = {
        ...props.profile,
        targetRole: "sde",
        onboardingStep: "evaluation",
      };
      props.step = "consent";
      props.consents.permissions.data_collection = true;
      props.evaluation = {
        ...props.evaluation,
        collectionStatus: "scanning",
        latestRun: scanning,
        progressPercentage: 50,
      };
      const previous = {
        ...props.evaluation,
        collectionStatus: status,
        latestRun: { ...scanning, status, completedAt: timestamp },
      };
      let finish!: (result: { data: typeof previous }) => void;
      vi.mocked(actions.readEvaluation).mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      vi.mocked(actions.startEvaluation).mockResolvedValue({
        data: { ...scanning, id: "fresh", status: "pending", startedAt: null },
      });
      await render();
      await click("Continue");
      expect(container.textContent).toContain(
        "Checking for an active evaluation",
      );
      expect(container.querySelector("progress")).toBeNull();
      await act(async () => finish({ data: previous }));
      expect(container.textContent).toContain("Review assessment inputs");
      expect(container.textContent).toContain("Previous evaluation");
      expect(container.textContent).not.toContain("50%");
      expect(button("Start Evaluation").disabled).toBe(false);
      await click("Start Evaluation");
      expect(actions.startEvaluation).toHaveBeenCalledOnce();
      expect(container.textContent).toContain("Queued");
      expect(container.textContent).not.toContain("Previous evaluation");
      expect(container.textContent).not.toContain("Start Evaluation");
    },
  );

  it("keeps an offline worker's reservation until recovery and refreshes on re-entry", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "evaluation",
    };
    props.consents.permissions.data_collection = true;
    await render();
    expect(button("Start Evaluation").disabled).toBe(false);
    await click("Previous");
    vi.mocked(actions.readEvaluation)
      .mockResolvedValueOnce({
        data: {
          ...props.evaluation,
          latestRun: scanning,
          collectionStatus: "scanning",
          progressPercentage: 50,
          workerOnline: false,
        },
      })
      .mockResolvedValueOnce({
        data: {
          ...props.evaluation,
          latestRun: {
            ...scanning,
            status: "failed",
            errorMessage: "stalled",
            completedAt: timestamp,
          },
          collectionStatus: "failed",
        },
      });
    await click("Continue");
    expect(container.textContent).toContain(
      "No evaluation worker has checked in",
    );
    expect(container.textContent).not.toContain("Start Evaluation");
    expect(container.querySelector("progress")?.value).toBe(50);
    await click("Refresh status");
    expect(container.textContent).toContain("The worker stopped");
    expect(button("Start Evaluation").disabled).toBe(false);
    expect(actions.startEvaluation).not.toHaveBeenCalled();
  });

  it("ignores a late status refresh from before a fresh submission", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "evaluation",
    };
    props.consents.permissions.data_collection = true;
    await render();
    let finish!: (result: { data: typeof props.evaluation }) => void;
    vi.mocked(actions.readEvaluation).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    vi.mocked(actions.startEvaluation).mockResolvedValue({
      data: { ...scanning, id: "new", status: "pending", startedAt: null },
    });
    await click("Refresh status");
    await click("Start Evaluation");
    await act(async () => finish({ data: props.evaluation }));
    expect(container.textContent).toContain("Queued");
    expect(container.textContent).not.toContain("Start Evaluation");
  });

  it("checks status again after a conflict from a simultaneous start in another tab", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "evaluation",
    };
    props.consents.permissions.data_collection = true;
    await render();
    vi.mocked(actions.startEvaluation).mockResolvedValueOnce({
      status: 409,
      error: "An evaluation is already running.",
    });
    vi.mocked(actions.readEvaluation).mockResolvedValueOnce({
      data: {
        ...props.evaluation,
        latestRun: scanning,
        collectionStatus: "scanning",
        progressPercentage: 50,
      },
    });
    await click("Start Evaluation");
    expect(container.querySelector("progress")?.value).toBe(50);
    expect(container.textContent).not.toContain("Start Evaluation");
    expect(actions.startEvaluation).toHaveBeenCalledOnce();
  });

  it("requires a valid role, restores saved progress, and can skip both optional steps", async () => {
    await render();
    expect(heading()).toBe("Target role");
    expect(button("PDF resume").disabled).toBe(true);
    await click("Save and continue");
    expect(actions.updateProfile).not.toHaveBeenCalled();
    const backend =
      container.querySelector<HTMLInputElement>('[value="backend"]');
    if (!backend) throw new Error("Missing Backend option");
    await act(() => backend.click());
    await click("Save and continue");
    expect(actions.updateProfile).toHaveBeenCalledWith({
      targetRole: "backend",
      onboardingStep: "profile",
    });
    expect(heading()).toBe("Candidate profile");
    expect(document.activeElement).toBe(container.querySelector("h2"));
    field("portfolioUrl").value = "ftp://example.test";
    await click("Save and continue");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "HTTP or HTTPS",
    );
    field("portfolioUrl").value = "https://example.test";
    await click("Save and continue");
    await reopen();
    expect(heading()).toBe("Linked accounts");
    await click("Continue");
    await click("Continue");
    await click("Skip resume");
    await click("Skip projects");
    expect(heading()).toBe("Data permissions");
    expect(props.profile).toMatchObject({
      onboardingStep: "consent",
      deploymentUrls: [],
    });
    expect(actions.uploadResume).not.toHaveBeenCalled();
  });

  it("renders an issued verification challenge, upstream unavailability, and API-confirmed verification", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "verification",
    };
    const codingAccount = { ...account, platform: "codeforces" as const };
    props.accounts = [codingAccount];
    const challenge = {
      platform: "codeforces" as const,
      handle: account.handle,
      verificationToken: "devrank-browser-fixture",
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
      instructions: "Fixture",
    };
    vi.mocked(actions.issueChallenge).mockResolvedValue({ data: challenge });
    vi.mocked(actions.verifyAccount)
      .mockResolvedValueOnce({
        status: 502,
        error:
          "DevRank could not read public data from Codeforces. Try again shortly.",
        platformReason: "upstream_unavailable",
      })
      .mockResolvedValueOnce({
        data: {
          ...codingAccount,
          isVerified: true,
          ownershipStatus: "verified",
          verifiedAt: timestamp,
        },
      });
    await render();
    expect(container.textContent).toContain("Ownership unverified");
    await click("Get verification token");
    expect(container.textContent).toContain(challenge.verificationToken);
    await click("Check public profile");
    expect(container.textContent).toContain("Verification data unavailable");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Try again shortly.",
    );
    expect(button("Enter manual stats")).toBeTruthy();
    await click("Check public profile");
    expect(actions.verifyAccount).toHaveBeenCalledWith(
      "codeforces",
      challenge.verificationToken,
    );
    expect(container.textContent).toContain("Ownership verified");
    expect(container.textContent).not.toContain(challenge.verificationToken);
  });

  it("renders handle guidance, a duplicate conflict, and an already-linked confirmation", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "platforms",
    };
    const github = { ...account, platform: "github" as const };
    props.accounts = [github];
    vi.mocked(actions.linkAccount)
      .mockResolvedValueOnce({
        status: 409,
        platformReason: "duplicate_account",
        error:
          "This account is already verified on another DevRank profile. Check the handle or link a different account you own.",
      })
      .mockResolvedValueOnce({ data: github });
    await render();

    const setHandle = async (value: string) => {
      await act(() => {
        const input = field("handle");
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };

    await setHandle("invalid handle");
    await click("Update link");
    expect(actions.linkAccount).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Enter a GitHub handle",
    );
    await setHandle("other-developer");
    await click("Update link");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "already verified on another DevRank profile",
    );
    await setHandle(github.handle.toUpperCase());
    await click("Update link");
    expect(container.textContent).toContain(
      "This GitHub account is already linked.",
    );
  });

  it("explains local expiry and renews again when the API rejects a stale challenge", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "verification",
    };
    props.accounts = [
      {
        ...account,
        platform: "codeforces",
        verificationToken: "devrank-expired",
        verificationExpiresAt: timestamp,
      },
    ];
    const challenge = {
      platform: "codeforces" as const,
      handle: account.handle,
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
      instructions: "Fixture",
    };
    vi.mocked(actions.issueChallenge)
      .mockResolvedValueOnce({
        data: { ...challenge, verificationToken: "devrank-first" },
      })
      .mockResolvedValueOnce({
        data: { ...challenge, verificationToken: "devrank-renewed" },
      });
    vi.mocked(actions.verifyAccount).mockResolvedValueOnce({
      status: 400,
      platformReason: "challenge_mismatch",
      error:
        "This verification token is out of date. Renew the challenge, replace the token on your public profile, and check again.",
    });
    await render();
    expect(container.textContent).toContain("Your verification token expired.");
    expect(container.textContent).not.toContain("devrank-expired");
    await click("Renew challenge");
    await click("Check public profile");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "This verification token is out of date",
    );
    expect(container.textContent).not.toContain("devrank-first");
    await click("Renew challenge");
    expect(container.textContent).toContain("devrank-renewed");
  });

  it("labels capability and distinguishes an old claim from a GitHub cross-reference", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "verification",
    };
    props.accounts = [
      {
        ...account,
        platform: "github",
        id: "github",
        isVerified: true,
        ownershipStatus: "verified",
      },
      { ...account, isVerified: true },
    ];
    vi.mocked(actions.checkCrossLinks).mockResolvedValueOnce({
      data: [
        {
          ...account,
          isVerified: false,
          ownershipStatus: "cross_referenced",
          crossReferencedAt: timestamp,
        },
      ],
    });
    await render();
    expect(container.textContent).toContain("Reverification required");
    expect(container.textContent).toContain(
      "Ownership verification is unavailable",
    );
    await click("Check GitHub profile links");
    expect(container.textContent).toContain("Cross-referenced");
    expect(container.textContent).toContain(
      "Ownership requires proof on the destination platform.",
    );
    expect(button("Enter manual stats")).toBeTruthy();
  });

  it.each([false, true])(
    "shows LeetCode metrics mode before linking (authorized: %s)",
    async (authorized) => {
      props.profile = {
        ...props.profile,
        targetRole: "sde",
        onboardingStep: "platforms",
      };
      props.capabilities = platformCapabilities(authorized);
      await render();
      const select = container.querySelector<HTMLSelectElement>(
        'select[name="platform"]',
      )!;
      await act(() => {
        select.value = "leetcode";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(container.textContent).toContain(
        authorized
          ? "Authorized automatic metrics"
          : "Automatic metrics unavailable",
      );
      expect(container.textContent).toContain(
        "Ownership verification unavailable",
      );
      expect(container.textContent).toContain("Manual stats available");
    },
  );

  it("keeps manual stats available when a GitHub cross-link check fails", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "sde",
      onboardingStep: "verification",
    };
    props.accounts = [
      {
        ...account,
        platform: "github",
        id: "github",
        isVerified: true,
        ownershipStatus: "verified",
      },
      { ...account, platform: "gfg", collectionMethod: "manual_entry" },
    ];
    vi.mocked(actions.checkCrossLinks).mockResolvedValueOnce({
      status: 502,
      platformReason: "upstream_unavailable",
      error:
        "DevRank could not read public data from GitHub. Try again shortly.",
    });
    await render();
    expect(button("Enter manual stats")).toBeTruthy();
    await click("Check GitHub profile links");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "DevRank could not read public data from GitHub",
    );
    expect(button("Enter manual stats").disabled).toBe(false);
    expect(container.textContent).toContain("manual stats as self-reported");
  });

  it("validates PDF selection, displays server validation feedback, and supports upload and deletion", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "frontend",
      onboardingStep: "resume",
    };
    vi.mocked(actions.uploadResume)
      .mockResolvedValueOnce({ status: 400, error: "Invalid PDF structure" })
      .mockResolvedValueOnce({
        data: { id: "document", uploadedAt: timestamp, sizeBytes: 6 },
      });
    vi.mocked(actions.removeResume).mockResolvedValue({ data: true });
    await render();
    const NativeFormData = window.FormData;
    async function submitFile(file: File) {
      const form = field("resume").form;
      if (!form) throw new Error("Missing resume form");
      // jsdom does not expose a way to set a file input's native FileList.
      vi.stubGlobal(
        "FormData",
        class extends NativeFormData {
          constructor() {
            super();
            this.set("resume", file);
          }
        },
      );
      await act(async () => {
        form.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      });
      vi.stubGlobal("FormData", NativeFormData);
    }
    await submitFile(new File(["bad"], "resume.txt", { type: "text/plain" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "PDF format",
    );
    expect(actions.uploadResume).not.toHaveBeenCalled();
    await submitFile(
      new File(["x".repeat(513)], "resume.pdf", { type: "application/pdf" }),
    );
    expect(actions.uploadResume).not.toHaveBeenCalled();
    const pdf = new File(["%PDF-1"], "resume.pdf", { type: "application/pdf" });
    await submitFile(pdf);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Invalid PDF structure",
    );
    await submitFile(pdf);
    expect(container.textContent).toContain("PDF stored");
    expect(container.querySelector<HTMLAnchorElement>("a")?.pathname).toBe(
      "/candidate/onboarding/resume",
    );
    await click("Delete PDF");
    await click("Confirm");
    expect(container.textContent).toContain("No resume uploaded.");
  });

  it("shows required inputs and unverified evidence without blocking optional omissions", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "frontend",
      onboardingStep: "evaluation",
    };
    props.accounts = [{ ...account, isVerified: false }];
    props.consents.permissions.data_collection = true;
    await render();
    const review = container.querySelector(
      '[aria-label="Review assessment inputs"]',
    );
    expect(review?.textContent).toContain("Target role · required");
    expect(review?.textContent).toContain("Ownership unverified");
    expect(review?.textContent).toContain("No resume uploaded");
    expect(button("Start Evaluation").disabled).toBe(false);
    await click("Previous");
    expect(heading()).toBe("Data permissions");
    const step = container.querySelector<HTMLSelectElement>("nav select")!;
    await act(() => {
      step.value = "evaluation";
      step.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(heading()).toBe("Evaluation");
  });

  it("keeps resume sharing independent, supports revocation, and blocks duplicate submissions locally", async () => {
    props.profile = {
      ...props.profile,
      targetRole: "full_stack",
      onboardingStep: "consent",
    };
    vi.mocked(actions.saveConsents).mockImplementation(async ({ consents }) => {
      for (const { purpose, granted } of consents) {
        props.consents = {
          ...props.consents,
          permissions: { ...props.consents.permissions, [purpose]: granted },
        };
      }
      return { data: props.consents };
    });
    let resolve: (
      value: Awaited<ReturnType<typeof actions.startEvaluation>>,
    ) => void = () => undefined;
    vi.mocked(actions.startEvaluation).mockReturnValue(
      new Promise((complete) => {
        resolve = complete;
      }),
    );
    await render();
    await click("Grant Recruiter Resume Access");
    expect(button("Grant Data Collection & Evaluation")).toBeTruthy();
    await click("Revoke Recruiter Resume Access");
    await click("Confirm");
    expect(button("Grant Recruiter Resume Access")).toBeTruthy();
    await click("Continue");
    expect(button("Start Evaluation").disabled).toBe(true);
    await click("Review data permissions");
    await click("Grant Data Collection & Evaluation");
    await click("Continue");
    await act(async () => {
      const submit = button("Start Evaluation");
      submit.click();
      submit.click();
    });
    expect(actions.startEvaluation).toHaveBeenCalledTimes(1);
    await act(async () =>
      resolve({
        data: {
          id: "run",
          candidateProfileId: "profile",
          status: "pending",
          triggeredBy: null,
          startedAt: null,
          completedAt: null,
          errorMessage: null,
          metadata: null,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      }),
    );
    expect(container.textContent).toContain("Queued");
    expect(container.textContent).not.toContain("Start Evaluation");
  });

  it("polls active work, offers manual fallback, and respects a retry cooldown", async () => {
    vi.useFakeTimers();
    try {
      props.profile = {
        ...props.profile,
        targetRole: "frontend",
        onboardingStep: "evaluation",
      };
      props.consents.permissions.data_collection = true;
      props.accounts = [account];
      const run = {
        id: "run",
        candidateProfileId: "profile",
        status: "collecting" as const,
        triggeredBy: null,
        startedAt: timestamp,
        completedAt: null,
        errorMessage: null,
        metadata: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      props.evaluation = {
        ...props.evaluation,
        collectionStatus: "collecting",
        latestRun: run,
        progressPercentage: 20,
      };
      const failed = {
        ...props.evaluation,
        collectionStatus: "failed" as const,
        latestRun: {
          ...run,
          status: "failed" as const,
          errorMessage: "upstream_retry",
        },
        manualFallbackPlatforms: ["leetcode" as const],
      };
      vi.mocked(actions.readEvaluation)
        .mockResolvedValueOnce({ data: props.evaluation })
        .mockResolvedValueOnce({ status: 503, error: "Status unavailable" })
        .mockResolvedValue({ data: failed });
      vi.mocked(actions.startEvaluation).mockResolvedValue({
        status: 429,
        error: "Collection cooldown is active",
        retryAt: new Date(Date.now() + 20_000).toISOString(),
      });
      await render();
      expect(container.querySelector("progress")?.value).toBe(20);
      await act(() => vi.advanceTimersByTimeAsync(4000));
      expect(container.textContent).toContain("Status unavailable");
      await act(() => vi.advanceTimersByTimeAsync(4000));
      expect(container.textContent).toContain("Evaluation failed");
      expect(button("Add LeetCode stats")).toBeTruthy();
      await click("Start Evaluation");
      expect(button("Start Evaluation").disabled).toBe(true);
      await act(() => vi.advanceTimersByTimeAsync(12000));
      expect(button("Start Evaluation").disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("tracks step navigation, restores history and clamps an inaccessible step", async () => {
  props.profile = {
    ...props.profile,
    targetRole: "sde",
    onboardingStep: "consent",
  };
  props.step = "platforms";
  history.replaceState(
    null,
    "",
    "/candidate/onboarding?step=platforms&ref=history",
  );
  await render();
  await click("Continue");
  expect(location.search).toBe("?step=verification&ref=history");
  await act(() => {
    history.replaceState(null, "", "?step=platforms");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(heading()).toBe("Linked accounts");
  await act(() => {
    history.replaceState(null, "", "?step=evaluation");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(heading()).toBe("Data permissions");
  expect(location.search).toBe("?step=consent");
});

it("names the linked handle and blocks blank replacements", async () => {
  props.profile = {
    ...props.profile,
    targetRole: "sde",
    onboardingStep: "platforms",
  };
  props.accounts = [{ ...account, platform: "github" }];
  await render();
  expect(container.textContent).toContain("Linked as developer");
  expect(button("Update link").disabled).toBe(true);
});

it("distinguishes saved manual data from the last collection failure", async () => {
  props.profile = {
    ...props.profile,
    targetRole: "sde",
    onboardingStep: "evaluation",
  };
  props.accounts = [{ ...account, manualStats: { problemsSolved: 217 } }];
  props.evaluation.manualFallbackPlatforms = ["leetcode"];
  await render();
  expect(container.textContent).toContain("Saved for next evaluation");
  expect(container.textContent).not.toContain("When available, add");
});
