import { describe, expect, it } from "vitest";
import { workspaceLinks } from "./workspace-links";

describe("workspace navigation", () => {
  it("keeps the selected job and explicit blind-review setting across hiring views", () => {
    const path = "/recruiter/dashboard";
    const job = "cl12345678901234567890123";
    const groups = workspaceLinks(
      "recruiter",
      path,
      new URLSearchParams({
        tab: "discovery",
        job,
        blindReview: "false",
        search: "frontend",
      }),
    );
    const items = groups[0].links;
    expect(
      items.filter((link) => link.current).map((link) => link.label),
    ).toEqual(["Discovery"]);
    expect(items.find((link) => link.label === "Pipeline")?.href).toBe(
      `${path}?tab=pipeline&job=${job}&blindReview=false`,
    );
    expect(items.find((link) => link.label === "Calibration")?.href).toBe(
      `${path}?tab=calibration`,
    );
    expect(items.find((link) => link.label === "Jobs")?.href).toBe(
      `${path}?tab=jobs&job=${job}`,
    );
  });

  it.each(["", "tab=unknown", "tab=pipeline&tab=discovery"])(
    "follows the dashboard's default jobs view for %s",
    (query) => {
      const [group] = workspaceLinks(
        "recruiter",
        "/recruiter/dashboard",
        new URLSearchParams(query),
      );
      expect(group.links.find((link) => link.current)?.label).toBe("Jobs");
    },
  );

  it("marks a nested admin application as a location within the applications section", () => {
    const [group] = workspaceLinks(
      "admin",
      "/workspace/applications/example",
      new URLSearchParams(),
    );
    expect(group.links.filter((link) => link.current)).toMatchObject([
      { href: "/workspace/applications", current: "location" },
    ]);
  });

  it("provides the dashboard history shortcut without a second current page", () => {
    const [group] = workspaceLinks(
      "candidate",
      "/candidate/dashboard",
      new URLSearchParams(),
    );
    expect(group.links.filter((link) => link.current)).toMatchObject([
      { label: "Dashboard", current: "page" },
    ]);
    expect(
      group.links.find((link) => link.label === "Assessment history")?.href,
    ).toBe("/candidate/dashboard#score-progression");
  });
});

it("marks only the assessment history location when the fragment is active", () => {
  const [group] = workspaceLinks(
    "candidate",
    "/candidate/dashboard",
    new URLSearchParams(),
    true,
  );
  expect(group.links.filter((link) => link.current)).toMatchObject([
    { label: "Assessment history", current: "location" },
  ]);
});
