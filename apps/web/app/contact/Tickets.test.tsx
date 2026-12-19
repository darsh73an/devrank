import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { apiFetch } from "../../lib/api";
import { Tickets } from "./Tickets";

vi.mock("../../lib/session", () => ({
  getSessionToken: async () => "owner-token",
}));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  apiFetch: vi.fn(),
}));

const reference = "d8311453-890d-4ae0-a3bb-a731ef3a2450";
const ticket = {
  reference,
  subject: "Evaluation question",
  status: "Resolved",
  category: "Developer evaluation and scoring",
  createdAt: "2026-12-15T00:00:00.000Z",
  message: "Where can I see the evidence?",
  replies: [],
};

it("uses owner filters and retains them in the ticket and page links", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(
    Response.json({ data: { tickets: [ticket], total: 21 } }),
  );
  const markup = renderToStaticMarkup(
    await Tickets({
      searchParams: Promise.resolve({ status: "Resolved", q: "Evaluation" }),
    }),
  );
  expect(apiFetch).toHaveBeenLastCalledWith(
    "/api/v1/support?status=Resolved&q=Evaluation",
    "owner-token",
  );
  expect(markup).toContain(
    `status=Resolved&amp;q=Evaluation&amp;ticket=${reference}`,
  );
  expect(markup).toContain("status=Resolved&amp;q=Evaluation&amp;page=2");
  expect(markup).toContain("Evaluation question");
  expect(markup).not.toContain("<table");
});

it("shows the original request and time but no reply form on a resolved ticket", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(Response.json({ data: ticket }));
  const markup = renderToStaticMarkup(
    await Tickets({ searchParams: Promise.resolve({ ticket: reference }) }),
  );
  expect(markup).toContain("<h1>Evaluation question</h1>");
  expect(markup).toContain(`dateTime="${ticket.createdAt}"`);
  expect(markup).toContain("Where can I see the evidence?");
  expect(markup).not.toContain("Post reply");
});

it("labels staff notes and manual outcomes without implying delivery", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(
    Response.json({
      data: {
        ...ticket,
        status: "Open",
        ownerId: null,
        replies: [null, "Draft", "Failed", "StaffConfirmed"].map(
          (guestState, i) => ({
            guestState,
            id: String(i),
            administrator: true,
            message: "Example",
            createdAt: ticket.createdAt,
          }),
        ),
      },
    }),
  );
  const markup = renderToStaticMarkup(
    await Tickets({
      admin: true,
      searchParams: Promise.resolve({ ticket: reference }),
    }),
  );
  expect(markup).toContain("Internal note");
  expect(markup).toContain("Guest reply draft · unsent");
  expect(markup).toContain("Manual send failed");
  expect(markup).toContain("Staff confirmed manual send · receipt unknown");
  expect(markup.match(/Record manual outcome/g)).toHaveLength(2);
  expect(markup).toContain("unverified address");
});
