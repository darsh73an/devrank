import { expect, it } from "vitest";
import { NotificationDestinationSchema, NotificationQuerySchema } from "../src";

it("allows only explicit notification destinations with constrained references", () => {
  for (const destination of [
    "/candidate/dashboard",
    "/become-a-recruiter",
    "/settings/connected-accounts",
    "/workspace",
    "/workspace/applications/application_1",
    "/contact/tickets?ticket=a1-b2",
    "/workspace/support?ticket=a1-b2",
    "/recruiter/dashboard?tab=pipeline&job=job_1",
  ])
    expect(NotificationDestinationSchema.parse(destination)).toBe(destination);

  for (const destination of [
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "javascript:alert(1)",
    "/workspace/applications/../..",
    "/workspace/applications/%2f%2fexample.test",
    "/workspace/applications/id\n",
    "/workspace/support?ticket=id&token=secret",
    "/contact/tickets?ticket=id#unsafe",
    "/recruiter/dashboard?tab=pipeline&job=job?next=/",
    "/scorecards/private-token",
  ])
    expect(
      NotificationDestinationSchema.safeParse(destination).success,
      destination,
    ).toBe(false);
});

it("rejects malformed cursors and supplies defaults with a bounded limit", () => {
  expect(NotificationQuerySchema.parse({})).toEqual({
    status: "all",
    limit: 20,
  });
  expect(
    NotificationQuerySchema.parse({
      cursor: "2026-12-15T00:00:00.000Z~some_id",
      limit: "30",
    }).limit,
  ).toBe(30);
  for (const cursor of [
    "date~id",
    "2026-12-15~id",
    "2026-12-15T00:00:00.000Z~",
    "2026-12-15T00:00:00.000Z~id~two",
  ])
    expect(NotificationQuerySchema.safeParse({ cursor }).success).toBe(false);
});
