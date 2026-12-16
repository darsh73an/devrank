import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PublicProfessionalProfile, { dynamic, metadata } from "./page";

const id = "7ae65908-2999-4ac4-b6ca-cdb4ba286cef";
const params = (publicId = id) => ({ params: Promise.resolve({ publicId }) });
const fixture = {
  name: "Ada Quinn",
  headline: "Backend engineer",
  bio: "Builds reliable services",
  location: "Remote",
  openToWork: true,
  availability: "flexible",
  portfolioUrl: "https://portfolio.example.test/",
  linkedinUrl: null,
  github: { handle: "ada", url: "https://github.com/ada", isVerified: true },
  skills: [
    { id: "private-skill-id", name: "TypeScript", source: "self_reported" },
  ],
  education: [],
  experience: [],
  featuredProjects: [],
  email: "private-email@example.test",
  resume: "private-resume",
  imageUrl: "https://private-avatar.test/",
  scorecard: "private-evaluation",
  token: "private-token",
};

afterEach(() => vi.unstubAllGlobals());

describe("anonymous professional profile", () => {
  it("fetches without credentials or caching and renders only public fields and safe links", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json({ success: true, data: fixture, requestId: "test" }),
      );
    vi.stubGlobal("fetch", fetch);
    const markup = renderToStaticMarkup(
      await PublicProfessionalProfile(params()),
    );
    expect(dynamic).toBe("force-dynamic");
    expect(metadata).toMatchObject({
      robots: { index: false, follow: false, noarchive: true },
      referrer: "no-referrer",
    });
    const [url, options] = fetch.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe(`/api/v1/public/profiles/${id}`);
    expect(options.cache).toBe("no-store");
    expect(new Headers(options.headers).has("Authorization")).toBe(false);
    expect(new Headers(options.headers).has("Cookie")).toBe(false);
    expect(markup).toContain("Ada Quinn");
    expect(markup).toContain("GitHub verified");
    expect(markup).toContain("Self-reported skills");
    expect(markup).toContain('rel="noopener noreferrer"');
    expect(markup).not.toMatch(/private-|<button|Edit profile/);
  });

  it("fetches again after revocation and returns the same missing state as a malformed ID", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ success: true, data: fixture, requestId: "test" }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await PublicProfessionalProfile(params());
    await expect(PublicProfessionalProfile(params())).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    await expect(
      PublicProfessionalProfile(params("invalid")),
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("shows a generic retry message when the upstream is temporarily unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("private upstream details", { status: 503 }),
        ),
    );
    const markup = renderToStaticMarkup(
      await PublicProfessionalProfile(params()),
    );
    expect(markup).toContain("DevRank could not load this profile.");
    expect(markup).toContain('href="">Try again</a>');
    expect(markup).not.toContain("private upstream details");
  });
});
