import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import PublicScorecardPage from "./page";

afterEach(() => vi.unstubAllGlobals());

it("renders the same shared assessment with score and source share, then with a withholding reason after revocation", async () => {
  const token = "a".repeat(43);
  const params = Promise.resolve({ token });
  const score = {
    role: "backend",
    scoredAt: "2026-12-17T00:00:00.000Z",
    expiresAt: "2026-12-18T00:00:00.000Z",
    overallScore: 83,
    readiness: "Ready",
    dataTrustScore: 1,
    confidenceLevel: "high",
    isInsufficientData: false,
    verifiedOwnershipPlatforms: ["github"],
    componentCoverage: { observed: 2, total: 3 },
  };
  const reason =
    "Renew ownership verification and run a fresh evaluation for the currently linked accounts.";
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ success: true, data: score, requestId: "test" }),
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          data: {
            ...score,
            overallScore: null,
            readiness: null,
            dataTrustScore: null,
            confidenceLevel: null,
            isInsufficientData: true,
            assessmentWithheldReason: reason,
          },
          requestId: "test",
        }),
      ),
  );
  const shared = renderToStaticMarkup(await PublicScorecardPage({ params }));
  expect(shared).toContain("100%");
  expect(shared).toContain("Interview readiness · experimental");
  expect(shared).toContain("Evidence freshness · unknown");
  expect(shared).toContain(
    "Share of selected observations from fetched data or deployment checks",
  );
  expect(shared).toContain("Verified account ownership");
  expect(shared).toContain("2 of 3 score components observed");
  expect(shared).not.toContain("high confidence");
  const withheld = renderToStaticMarkup(await PublicScorecardPage({ params }));
  expect(withheld).toContain(reason);
  expect(withheld).not.toContain("Developer Score");
  expect(withheld).not.toContain("Interview readiness");
  expect(withheld).not.toContain("Verified account ownership");
});
