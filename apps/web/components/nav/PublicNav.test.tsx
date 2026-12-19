// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import MethodologyPage from "../../app/methodology/page";
import { PublicNav } from "./PublicNav";

const fixture = vi.hoisted(() => ({
  configured: true,
  useAuth: vi.fn(),
}));

vi.mock("../../lib/auth-config", () => ({
  get clerkConfigured() {
    return fixture.configured;
  },
}));
vi.mock("@clerk/nextjs", () => ({ useAuth: fixture.useAuth }));
vi.mock("next/navigation", () => ({ usePathname: () => "/methodology" }));
vi.mock("./AccountMenu", () => ({
  AccountMenu: () => <button>Account</button>,
}));
vi.mock("../notifications/NotificationBell", () => ({
  NotificationBell: () => <button>Notifications</button>,
}));

beforeEach(() => {
  fixture.configured = true;
  fixture.useAuth.mockReset();
});

function header(page = <MethodologyPage />) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(page);
  return host.querySelector("header")!;
}

it("offers the role-aware workspace on Methodology in both menus for an active session", () => {
  fixture.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true });
  const nav = header();
  expect(nav.textContent).not.toContain("Sign in");
  expect(
    nav.querySelector('.workspace-controls a[href="/workspace"]'),
  ).toBeTruthy();
  expect(nav.querySelector('dialog a[href="/workspace"]')).toBeTruthy();
  expect(nav.textContent).toContain("Account");
});

it("keeps authentication controls neutral until the static page knows the session", () => {
  fixture.useAuth.mockReturnValue({ isLoaded: false });
  const nav = header();
  expect(
    nav.querySelector('a[href="/sign-in"], a[href="/workspace"]'),
  ).toBeNull();
  expect(nav.textContent).toContain("Methodology");
});

it("shows Sign in to guests without mounting account controls", () => {
  fixture.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false });
  const nav = header();
  expect(nav.querySelector('a[href="/sign-in"]')?.textContent).toBe("Sign in");
  expect(nav.textContent).not.toMatch(/Account|Workspace|Notifications/);
});

it("keeps public navigation available without a Clerk provider", () => {
  fixture.configured = false;
  expect(header().textContent).toContain("Sign in");
  expect(fixture.useAuth).not.toHaveBeenCalled();
});

it("uses the server session while loading and follows Clerk after sign-out", () => {
  fixture.useAuth.mockReturnValue({ isLoaded: false });
  expect(header(<PublicNav signedIn />).textContent).toContain("Workspace");
  fixture.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false });
  expect(header(<PublicNav signedIn />).textContent).toContain("Sign in");
});

it("keeps auth screens free of recursive sign-in links and session reads", () => {
  expect(header(<PublicNav variant="minimal" />).textContent).not.toMatch(
    /Sign in|Workspace/,
  );
  expect(fixture.useAuth).not.toHaveBeenCalled();
});

it.each([true, false])(
  "keeps shared links compact with signedIn=%s",
  (isSignedIn) => {
    fixture.useAuth.mockReturnValue({ isLoaded: true, isSignedIn });
    const nav = header(<PublicNav variant="shared" />);
    expect(
      nav.querySelector(".workspace-controls a")?.getAttribute("href"),
    ).toBe(isSignedIn ? "/workspace" : "/sign-in");
    expect(nav.textContent).not.toMatch(/Account|Notifications/);
    expect(nav.querySelector("dialog")).toBeNull();
  },
);
