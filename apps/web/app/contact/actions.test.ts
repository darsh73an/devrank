import { expect, it, vi } from "vitest";
import { apiFetch } from "../../lib/api";
import { headers } from "next/headers";
import { submitSupport, updateTicket } from "./actions";
vi.mock("../../lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("../../lib/session", () => ({
  getSessionToken: async () => "account-token",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("../../lib/auth-config", () => ({ clerkConfigured: false }));
it("posts only the reply body when React supplies action metadata", async () => {
  const form = new FormData();
  form.set("message", "Example reply");
  form.set("$ACTION_KEY", "fixture");
  vi.mocked(apiFetch).mockResolvedValue(new Response(null, { status: 200 }));
  const reference = crypto.randomUUID();
  await updateTicket(false, reference, form);
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/v1/support/" + reference + "/replies",
    "account-token",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ message: "Example reply" }),
    }),
  );
});

it.each([
  ["", "203.0.113.20", undefined],
  ["1", "203.0.113.20, 203.0.113.21", undefined],
  ["1", "203.0.113.20", "203.0.113.20"],
  ["1", "2001:db8::2", "2001:db8::2"],
])(
  "forwards only a single ingress address when configured (%s, %s)",
  async (mode, edge, expected) => {
    vi.stubEnv("TRUST_EDGE_CLIENT_IP", mode);
    try {
      vi.mocked(headers).mockResolvedValue(
        new Headers({
          "x-devrank-client-ip": edge,
          "x-forwarded-for": "203.0.113.99",
        }),
      );
      const reference = crypto.randomUUID();
      vi.mocked(apiFetch).mockResolvedValue(
        Response.json({ data: { reference } }),
      );
      await expect(submitSupport(new FormData(), "fixture")).resolves.toEqual({
        reference,
      });
      const forwarded = new Headers(
        vi.mocked(apiFetch).mock.lastCall?.[2]?.headers,
      );
      expect(forwarded.get("x-forwarded-for")).toBe(expected ?? null);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

it("reports an unconfirmed submission when the response has no valid ticket reference", async () => {
  vi.mocked(apiFetch).mockResolvedValue(Response.json({ data: {} }));
  await expect(
    submitSupport(new FormData(), crypto.randomUUID()),
  ).resolves.toEqual({
    error: "The ticket could not be confirmed. Try again.",
  });
});

it("records a confirmed mailbox outcome with no message or recipient override", async () => {
  const form = new FormData();
  form.set("replyId", "draft-id");
  form.set("outcome", "StaffConfirmed");
  form.set("confirmed", "yes");
  form.set("email", "ignored@example.test");
  const reference = crypto.randomUUID();
  vi.mocked(apiFetch).mockResolvedValueOnce(
    new Response(null, { status: 409 }),
  );
  await expect(updateTicket(true, reference, form)).rejects.toThrow(
    "could not be updated",
  );
  expect(apiFetch).toHaveBeenLastCalledWith(
    "/api/v1/admin/support/" + reference + "/guest-outcome",
    "account-token",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        replyId: "draft-id",
        outcome: "StaffConfirmed",
        confirmed: true,
      }),
    }),
  );
});
