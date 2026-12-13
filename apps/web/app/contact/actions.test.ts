import { expect, it, vi } from "vitest";
import { apiFetch } from "../../lib/api";
import { updateTicket } from "./actions";
vi.mock("../../lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("../../lib/session", () => ({
  getSessionToken: async () => "account-token",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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
