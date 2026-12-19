// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicProfessionalProfileSchema } from "@devrank/contracts";
import type { OwnerProfile } from "../../../../lib/professional-profile";
import * as actions from "./actions";
import { CandidateProfile } from "./CandidateProfile";

vi.mock("./actions", () => ({
  loadProfessionalPreview: vi.fn(),
  publishProfessionalProfile: vi.fn(),
  removeProfessionalRecord: vi.fn(),
  revokeProfessionalProfile: vi.fn(),
  saveProfessionalRecord: vi.fn(),
  updateProfessionalDetails: vi.fn(),
}));

const publicId = "7ae65908-2999-4ac4-b6ca-cdb4ba286cef";
const date = "2025-08-01";
const privateProfile: OwnerProfile = {
  name: "Ada Quinn",
  imageUrl: "https://img.clerk.test/owner-avatar",
  headline: null,
  bio: null,
  location: null,
  availability: null,
  openToWork: false,
  github: { handle: "ada", url: "https://github.com/ada", isVerified: true },
  portfolioUrl: null,
  linkedinUrl: null,
  skills: [{ id: "skill", name: "TypeScript", source: "self_reported" }],
  education: [],
  experience: [],
  featuredProjects: [],
  visibility: { visibility: "private", publicId: null, consentedAt: null },
  completeness: {
    percentage: 29,
    completedSections: ["skills", "links"],
    missingSections: ["headline", "bio", "background"],
    recommendations: [
      { section: "headline", message: "Add a headline about your work." },
      { section: "bio", message: "Describe your interests." },
      {
        section: "background",
        message: "Add education, a project, or experience.",
      },
    ],
  },
};

let root: Root;
let container: HTMLDivElement;
const render = (profile = privateProfile) =>
  act(() =>
    root.render(
      <CandidateProfile
        profile={profile}
        targetRole="Backend Developer"
        verifiedPlatforms={["leetcode"]}
      />,
    ),
  );
const button = (label: string, scope: ParentNode = container) => {
  const result = [...scope.querySelectorAll("button")].find(
    (element) =>
      (element.getAttribute("aria-label") ?? element.textContent?.trim()) ===
      label,
  );
  if (!result) throw new Error(`Button missing: ${label}`);
  return result;
};
const click = (label: string, scope?: ParentNode) =>
  act(() => button(label, scope).click());
const field = (name: string) => {
  const result = container.querySelector<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >(`[name="${name}"]`);
  if (!result) throw new Error(`Field missing: ${name}`);
  return result;
};
function fill(name: string, value: string) {
  const element = field(name);
  act(() => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element),
      "value",
    )?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  vi.spyOn(window, "confirm").mockReturnValue(false);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(actions.saveProfessionalRecord).mockResolvedValue({ data: true });
  vi.mocked(actions.updateProfessionalDetails).mockResolvedValue({
    data: true,
  });
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("professional candidate editor", () => {
  it("uses backend completeness and focuses the recommended profile field", async () => {
    await render();
    expect(container.querySelector("progress")?.value).toBe(29);
    expect(container.textContent).toContain(
      "Add education, a project, or experience.",
    );
    expect(container.textContent).toContain("Backend Developer");
    expect(container.textContent).toContain("LeetCode verified");
    act(() =>
      container
        .querySelector<HTMLAnchorElement>('[href="#profile-details"]')
        ?.click(),
    );
    expect(document.activeElement).toBe(field("headline"));
    fill("headline", "Building accessible tools");
    await click("Save");
    expect(actions.updateProfessionalDetails).toHaveBeenCalledWith({
      headline: "Building accessible tools",
    });
    await render({
      ...privateProfile,
      completeness: {
        percentage: 100,
        completedSections: [
          "headline",
          "bio",
          "location",
          "skills",
          "background",
          "links",
          "availability",
        ],
        missingSections: [],
        recommendations: [],
      },
    });
    expect(container.querySelector("progress")?.value).toBe(100);
    expect(container.textContent).toContain(
      "All recommended profile sections are complete.",
    );
  });

  it("retains a failed bio submission, guards unsaved navigation and saves once on retry", async () => {
    await render();
    await click("Edit bio");
    fill("bio", "A draft about back-end engineering.");
    await click("Edit profile");
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(field("bio").value).toBe("A draft about back-end engineering.");
    vi.mocked(actions.updateProfessionalDetails).mockResolvedValueOnce({
      error: "Try again later",
      status: 503,
    });
    await click("Save");
    expect(container.querySelector("form [role=alert]")?.textContent).toContain(
      "Try again later",
    );
    expect(field("bio").value).toBe("A draft about back-end engineering.");
    let finish!: (value: { data: boolean }) => void;
    vi.mocked(actions.updateProfessionalDetails).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const form = field("bio").closest("form")!;
    await act(() => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(actions.updateProfessionalDetails).toHaveBeenCalledTimes(2);
    expect(button("Save").getAttribute("aria-busy")).toBe("true");
    await act(() => finish({ data: true }));
    expect(container.querySelector('[name="bio"]')).toBeNull();
    expect(actions.updateProfessionalDetails).toHaveBeenLastCalledWith({
      bio: "A draft about back-end engineering.",
    });
  });

  it("restores a draft when returning to a different profile section", async () => {
    await render();
    await click("Edit bio");
    fill("bio", "Draft preserved across sections");
    vi.mocked(window.confirm).mockReturnValue(true);
    await click("Edit profile");
    expect(container.querySelector('[name="bio"]')).toBeNull();
    fill("headline", "A second draft");
    await click("Edit bio");
    expect(field("bio").value).toBe("Draft preserved across sections");
    await click("Cancel");
    await click("Edit profile");
    expect(field("headline").value).toBe("A second draft");
    await click("Save");
    expect(actions.updateProfessionalDetails).toHaveBeenCalledWith(
      expect.objectContaining({ headline: "A second draft" }),
    );
  });

  it("validates and cancels a biography edit", async () => {
    await render();
    await click("Edit bio");
    expect(field("bio").getAttribute("maxlength")).toBe("1000");
    fill("bio", "<tag>");
    await click("Save");
    expect(field("bio").getAttribute("aria-invalid")).toBe("true");
    expect(container.textContent).toContain("Use plain text");
    expect(actions.updateProfessionalDetails).not.toHaveBeenCalled();
    await click("Cancel");
    expect(container.querySelector('[name="bio"]')).toBeNull();
    expect(container.textContent).not.toContain("<tag>");
  });

  it("blocks normalized duplicate skills and supports add, edit and confirmed removal", async () => {
    await render();
    await click("Add skill");
    fill("name", " ＴＹＰＥＳＣＲＩＰＴ ");
    await click("Save");
    expect(container.textContent).toContain(
      "That skill is already on your profile.",
    );
    expect(actions.saveProfessionalRecord).not.toHaveBeenCalled();
    fill("name", "Rust");
    await click("Save");
    expect(actions.saveProfessionalRecord).toHaveBeenLastCalledWith(
      "skills",
      { name: "Rust" },
      undefined,
    );
    await click("Edit TypeScript");
    fill("name", "JavaScript");
    await click("Save");
    expect(actions.saveProfessionalRecord).toHaveBeenLastCalledWith(
      "skills",
      { name: "JavaScript" },
      "skill",
    );
    await click("Remove TypeScript");
    await click("Cancel", container.querySelector("dialog")!);
    expect(actions.removeProfessionalRecord).not.toHaveBeenCalled();
    vi.mocked(actions.removeProfessionalRecord).mockResolvedValueOnce({
      data: true,
    });
    await click("Remove TypeScript");
    await click("Remove", container.querySelector("dialog")!);
    expect(actions.removeProfessionalRecord).toHaveBeenCalledWith(
      "skills",
      "skill",
    );
  });

  it("validates education dates and omits the end date for ongoing studies", async () => {
    await render();
    await click("Add education");
    fill("institution", "University");
    fill("degree", "BSc");
    fill("fieldOfStudy", "Computer Science");
    fill("startDate", date);
    fill("endDate", "2024-01-01");
    await click("Save");
    expect(field("endDate").getAttribute("aria-invalid")).toBe("true");
    expect(actions.saveProfessionalRecord).not.toHaveBeenCalled();
    act(() => (field("currentlyStudying") as HTMLInputElement).click());
    expect(field("endDate").disabled).toBe(true);
    await click("Save");
    expect(actions.saveProfessionalRecord).toHaveBeenCalledWith(
      "education",
      {
        institution: "University",
        degree: "BSc",
        fieldOfStudy: "Computer Science",
        startDate: date,
        endDate: null,
        currentlyStudying: true,
        description: null,
      },
      undefined,
    );
  });

  it("opens the correct experience editor and saves an ongoing internship", async () => {
    await render();
    await click("Add role");
    expect(field("employmentType").value).toBe("full_time");
    await click("Cancel");
    await click("Add internship");
    expect(field("employmentType").value).toBe("internship");
    fill("company", "Example Labs");
    fill("position", "Engineering intern");
    fill("startDate", date);
    act(() => (field("currentlyWorking") as HTMLInputElement).click());
    await click("Save");
    expect(actions.saveProfessionalRecord).toHaveBeenCalledWith(
      "experience",
      {
        company: "Example Labs",
        position: "Engineering intern",
        employmentType: "internship",
        startDate: date,
        endDate: null,
        currentlyWorking: true,
        description: null,
      },
      undefined,
    );
  });

  it("saves project ordering, technologies and safe links", async () => {
    await render();
    await click("Add project");
    fill("name", "Compiler");
    fill("description", "A tiny compiler");
    fill("technologies", "Rust\nWebAssembly");
    fill("displayOrder", "9");
    fill("demoUrl", "javascript:alert(1)");
    await click("Save");
    expect(field("demoUrl").getAttribute("aria-invalid")).toBe("true");
    expect(actions.saveProfessionalRecord).not.toHaveBeenCalled();
    fill("demoUrl", "https://demo.example.test/");
    await click("Save");
    expect(actions.saveProfessionalRecord).toHaveBeenCalledWith(
      "featured-projects",
      {
        name: "Compiler",
        description: "A tiny compiler",
        technologies: ["Rust", "WebAssembly"],
        displayOrder: 9,
        repositoryUrl: null,
        demoUrl: "https://demo.example.test/",
        startDate: null,
        endDate: null,
      },
      undefined,
    );
  });
});

describe("profile publication controls", () => {
  it("loads a fresh allowlisted preview without publishing or showing the owner avatar", async () => {
    const publicProfile = PublicProfessionalProfileSchema.parse({
      ...privateProfile,
      headline: "Public headline",
    });
    vi.mocked(actions.loadProfessionalPreview).mockResolvedValue({
      data: publicProfile,
    });
    await render();
    await click("Public preview");
    const dialog = container.querySelector("dialog")!;
    expect(dialog.textContent).toContain("Public headline");
    expect(dialog.textContent).toContain("Self-reported skills");
    expect(dialog.textContent).not.toContain("Backend Developer");
    expect(dialog.querySelector("img")).toBeNull();
    expect(dialog.querySelectorAll("button")).toHaveLength(1);
    expect(actions.publishProfessionalProfile).not.toHaveBeenCalled();
    await click("Close preview", dialog);
    expect(document.activeElement).toBe(button("Public preview"));
    await click("Public preview");
    expect(actions.loadProfessionalPreview).toHaveBeenCalledTimes(2);
  });

  it("requires explicit consent and exposes revocation only for a published profile", async () => {
    await render();
    expect(button("Publish profile").disabled).toBe(true);
    expect(container.textContent).not.toContain("Share profile");
    vi.mocked(actions.publishProfessionalProfile).mockResolvedValue({
      data: true,
    });
    act(() =>
      container
        .querySelector<HTMLInputElement>("#visibility input[type=checkbox]")
        ?.click(),
    );
    await click("Publish profile");
    expect(actions.publishProfessionalProfile).toHaveBeenCalledWith({
      consent: true,
    });
    await render({
      ...privateProfile,
      visibility: {
        visibility: "public",
        publicId,
        consentedAt: "2026-12-15T12:00:00.000Z",
      },
    });
    expect(button("Share profile")).toBeDefined();
    expect(
      container
        .querySelector<HTMLInputElement>("#public-profile-url")
        ?.value.endsWith(publicId),
    ).toBe(true);
    await click("Disable visibility");
    expect(actions.revokeProfessionalProfile).not.toHaveBeenCalled();
    vi.mocked(actions.revokeProfessionalProfile).mockResolvedValue({
      data: true,
    });
    await click("Disable visibility", container.querySelector("dialog")!);
    expect(actions.revokeProfessionalProfile).toHaveBeenCalledOnce();
    await render();
    expect(container.querySelector("#public-profile-url")).toBeNull();
    expect(button("Publish profile").disabled).toBe(true);
  });
});

it("uses initials only when the owner image fails", async () => {
  await render();
  const image = container.querySelector("img")!;
  expect(image.parentElement?.textContent).not.toContain("AQ");
  await act(() => {
    image.dispatchEvent(new Event("error"));
  });
  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toContain("AQ");
});
