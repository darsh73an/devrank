import { NextRequest, type NextFetchEvent } from "next/server";
import { expect, it, vi } from "vitest";
import middleware from "./middleware";

const { authenticate } = vi.hoisted(() => ({
  authenticate: vi.fn(() => new Response(null, { status: 401 })),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: () => authenticate,
}));

vi.mock("./lib/auth-config", () => ({
  clerkConfigured: true,
  clerkRoutes: { signInUrl: "/sign-in" },
}));

it("serves the public methodology without Clerk and keeps candidate authentication", async () => {
  const event = {} as NextFetchEvent;
  const methodology = await middleware(
    new NextRequest("https://devrank.test/methodology"),
    event,
  );
  expect(methodology?.status).toBe(200);
  expect(authenticate).not.toHaveBeenCalled();

  const candidate = new NextRequest("https://devrank.test/candidate/dashboard");
  const protectedResponse = await middleware(candidate, event);
  expect(protectedResponse?.status).toBe(401);
  expect(authenticate).toHaveBeenCalledWith(candidate, event);
});
