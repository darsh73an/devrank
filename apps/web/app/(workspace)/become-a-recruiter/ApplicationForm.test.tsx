// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi } from "vitest";
import { ApplicationForm } from "./ApplicationForm";
import { submitApplication } from "./actions";
vi.mock("./actions", () => ({ submitApplication: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
it("restores the account draft, validates each step and reviews declarations before sending", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const draft = {
    fullName: "Ada Example",
    designation: "Recruiter",
    linkedin: "https://example.test/in/invalid",
    companyName: "Example",
    website: "https://example.test",
    size: "50",
    industry: "Software",
    location: "Remote",
    companyLinkedin: "https://linkedin.com/company/example",
    roles: "Engineer",
    levels: "Senior",
    requirements: "Backend",
    volume: "4",
    motivation: "Review assessments",
  };
  const render = () =>
    act(() =>
      root.render(
        <ApplicationForm userId="test" email="dev@example.test" name={null} />,
      ),
    );
  const submit = () => act(() => host.querySelector("form")!.requestSubmit());
  try {
    sessionStorage.setItem(
      "devrank-recruiter-draft-test",
      JSON.stringify(draft),
    );
    await render();
    expect(host.querySelector<HTMLInputElement>("input[readonly]")?.value).toBe(
      "dev@example.test",
    );
    await submit();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "LinkedIn",
    );
    const field = host.querySelector<HTMLInputElement>("[name=linkedin]")!;
    await act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field, "https://linkedin.com/in/ada");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const canUnload = () =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(canUnload()).toBe(true);
    await submit();
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain(
      "Company",
    );
    await submit();
    await submit();
    expect(host.textContent).toContain("Ada Example");
    expect(host.querySelector("form")?.checkValidity()).toBe(false);
    for (const box of host.querySelectorAll<HTMLInputElement>(
      '[type="checkbox"]',
    ))
      box.checked = true;
    vi.mocked(submitApplication).mockResolvedValue({
      error: "Please try again",
      status: 503,
    });
    await submit();
    expect(submitApplication).toHaveBeenCalledWith({
      ...draft,
      linkedin: "https://linkedin.com/in/ada",
      accurate: true,
      terms: true,
    });
    expect(host.textContent).toContain("Please try again");
    expect(canUnload()).toBe(false);
    vi.mocked(submitApplication).mockResolvedValue({
      data: {
        id: "application",
        status: "Pending",
        email: "dev@example.test",
        companyName: draft.companyName,
        fullName: draft.fullName,
        createdAt: "2026-12-15T00:00:00.000Z",
        reviewedAt: null,
      },
    });
    await submit();
    expect(canUnload()).toBe(true);
    expect(sessionStorage.getItem("devrank-recruiter-draft-test")).toBeNull();
  } finally {
    await act(() => root.unmount());
    host.remove();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});
