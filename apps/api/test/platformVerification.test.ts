import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  PLATFORM_METADATA,
  PlatformAccountSchema,
  PlatformVerificationChallengeSchema,
  type Platform,
} from "@devrank/contracts";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createCandidateRouter } from "../src/routes/candidate";
import {
  createPlatformVerifier,
  createVerificationFetchers,
  type TokenPlatform,
} from "../src/services/platformVerifier";

const tokenPlatforms: TokenPlatform[] = [
  "github",
  "codeforces",
  "codewars",
  "atcoder",
];
const token = `devrank-${"a".repeat(32)}`;

describe("public profile fetchers", () => {
  const cases: [TokenPlatform, string, Response][] = [
    [
      "github",
      "https://api.github.com/users/dev",
      Response.json({ login: "dev", bio: token }),
    ],
    [
      "codeforces",
      "https://codeforces.com/api/user.info?handles=dev",
      Response.json({
        status: "OK",
        result: [{ handle: "dev", lastName: token }],
      }),
    ],
    [
      "codewars",
      "https://www.codewars.com/api/v1/users/dev",
      Response.json({ username: "dev", name: token }),
    ],
    [
      "atcoder",
      "https://atcoder.jp/users/dev?lang=en",
      new Response(
        `<title>dev - AtCoder</title><tr><th>Affiliation</th><td>${token}</td></tr>`,
      ),
    ],
  ];

  it.each(cases)(
    "reads trusted %s profile fields",
    async (platform, url, response) => {
      const fetchHttp = vi.fn<typeof fetch>().mockResolvedValue(response);
      const verifier = createPlatformVerifier(
        createVerificationFetchers(fetchHttp),
      );
      expect(await verifier.hasToken(platform, "dev", token)).toBe(true);
      expect(fetchHttp).toHaveBeenCalledWith(
        url,
        expect.objectContaining({ redirect: "error" }),
      );
    },
  );

  it("does not accept a token in unrelated HTML or an unexpected account", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(`<title>dev - AtCoder</title><script>${token}</script>`),
      )
      .mockResolvedValueOnce(
        Response.json({ login: "another-user", bio: token }),
      );
    const verifier = createPlatformVerifier(
      createVerificationFetchers(fetchHttp),
    );
    expect(await verifier.hasToken("atcoder", "dev", token)).toBe(false);
    await expect(
      verifier.hasToken("github", "dev", token),
    ).rejects.toMatchObject({ status: 502 });
  });

  it.each([
    [
      "github",
      () => new Response(null, { status: 404 }),
      "profile_unavailable",
    ],
    [
      "github",
      () => new Response("Bearer private-provider-token", { status: 429 }),
      "upstream_unavailable",
    ],
  ] as const)(
    "classifies failed %s profile lookups",
    async (platform, response, reason) => {
      const verifier = createPlatformVerifier(
        createVerificationFetchers(
          vi.fn<typeof fetch>().mockResolvedValue(response()),
        ),
      );
      await expect(
        verifier.hasToken(platform, "dev", token),
      ).rejects.toMatchObject({
        reason,
        message: expect.not.stringContaining("private-provider-token"),
      });
    },
  );

  it.each([
    [
      "github",
      () => new Response("private-payload", { status: 503 }),
      "http_error",
    ],
    ["github", () => new Response("{private-payload"), "invalid_response"],
    [
      "codeforces",
      () =>
        Response.json(
          { status: "FAILED", comment: "handle: dev not found" },
          { status: 400 },
        ),
      "not_found",
    ],
  ] as const)(
    "classifies %s failures without leaking lookup details",
    async (platform, response, reason) => {
      const log = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const fetchHttp = vi.fn<typeof fetch>().mockResolvedValue(response());
        const verifier = createPlatformVerifier(
          createVerificationFetchers(fetchHttp),
        );
        await expect(
          verifier.hasToken(platform, "dev", token),
        ).rejects.toMatchObject({
          upstream: { reason },
        });
        expect(fetchHttp).toHaveBeenCalledTimes(1);
        if (reason !== "not_found") {
          expect(log).toHaveBeenCalledWith(
            "Platform verification lookup failed",
            {
              platform,
              operation: "token",
              reason,
              ...(reason === "http_error" ? { status: 503 } : {}),
            },
          );
        }
        expect(JSON.stringify(log.mock.calls)).not.toContain("private-payload");
        expect(JSON.stringify(log.mock.calls)).not.toContain(token);
      } finally {
        log.mockRestore();
      }
    },
  );

  it("times out a stalled verification response body", async () => {
    const fetchHttp = vi.fn<typeof fetch>(
      async (_url, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener(
                "abort",
                () => controller.error(new Error("private-transport-detail")),
                { once: true },
              );
            },
          }),
        ),
    );
    const verifier = createPlatformVerifier(
      createVerificationFetchers(fetchHttp, 20),
    );
    await expect(
      verifier.hasToken("github", "dev", token),
    ).rejects.toMatchObject({
      reason: "upstream_unavailable",
      upstream: { reason: "timeout" },
    });
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it("honors a provider rate limit without retrying or logging credentials", async () => {
    const fetchHttp = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        async () =>
          new Response("private-payload", {
            status: 429,
            headers: { "Retry-After": "60" },
          }),
      )
      .mockImplementationOnce(async () =>
        Response.json({ username: "dev", name: token }),
      );
    const verifier = createPlatformVerifier(
      createVerificationFetchers(fetchHttp),
    );
    for (const handle of ["dev", "another-user"]) {
      await expect(
        verifier.hasToken("github", handle, token),
      ).rejects.toMatchObject({
        reason: "upstream_unavailable",
        upstream: {
          reason: "rate_limited",
          status: 429,
          retryAt: expect.any(String),
        },
      });
    }
    expect(fetchHttp).toHaveBeenCalledTimes(1);
    await expect(verifier.hasToken("codewars", "dev", token)).resolves.toBe(
      true,
    );
  });

  it.each([404, 503])(
    "skips optional GitHub link requests after a profile HTTP %s",
    async (status) => {
      const fetchHttp = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status }));
      const verifier = createPlatformVerifier(
        createVerificationFetchers(fetchHttp),
      );
      await expect(
        verifier.findCrossLinks("dev", [
          { platform: "leetcode", handle: "dev" },
        ]),
      ).rejects.toMatchObject({
        upstream: { reason: status === 404 ? "not_found" : "http_error" },
      });
      expect(fetchHttp).toHaveBeenCalledTimes(1);
    },
  );

  it("skips GitHub link sources once the profile references all requested accounts", async () => {
    const fetchHttp = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        login: "dev",
        blog: "https://leetcode.com/u/dev",
      }),
    );
    const verifier = createPlatformVerifier(
      createVerificationFetchers(fetchHttp),
    );
    const accounts = [{ platform: "leetcode", handle: "dev" }] as const;
    await expect(
      verifier.findCrossLinks("dev", [...accounts]),
    ).resolves.toEqual(accounts);
    expect(fetchHttp).toHaveBeenCalledTimes(1);
  });

  it("uses GitHub profile, social links and public root README without requesting embedded links", async () => {
    const fixtures = new Map<string, Response>([
      [
        "https://api.github.com/users/dev",
        Response.json({
          login: "dev",
          bio: "https://leetcode.com/u/dev",
          blog: "codeforces.com/profile/dev",
        }),
      ],
      [
        "https://api.github.com/users/dev/social_accounts?per_page=100",
        Response.json([{ url: "https://www.codewars.com/users/dev" }]),
      ],
      [
        "https://api.github.com/repos/dev/dev",
        Response.json({ private: false, full_name: "dev/dev" }),
      ],
      [
        "https://api.github.com/repos/dev/dev/contents/README.md",
        new Response(
          "[AtCoder](https://atcoder.jp/users/dev) https://example.test/external",
        ),
      ],
    ]);
    const fetchHttp = vi.fn<typeof fetch>(async (url) => {
      const fixture = fixtures.get(String(url));
      if (!fixture) throw new Error("Unexpected upstream URL");
      return fixture;
    });
    const verifier = createPlatformVerifier(
      createVerificationFetchers(fetchHttp),
    );
    const matches = await verifier.findCrossLinks("dev", [
      { platform: "leetcode", handle: "dev" },
      { platform: "codeforces", handle: "dev" },
      { platform: "codewars", handle: "dev" },
      { platform: "atcoder", handle: "dev" },
      { platform: "gfg", handle: "dev" },
    ]);
    expect(matches.map(({ platform }) => platform)).toEqual([
      "leetcode",
      "codeforces",
      "codewars",
      "atcoder",
    ]);
    expect(fetchHttp).toHaveBeenCalledTimes(4);
  });

  it("ignores README contents in a private repository", async () => {
    const fetchHttp = vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/repos/dev/dev")
        return Response.json({ private: true, full_name: "dev/dev" });
      if (path === "/users/dev/social_accounts") return Response.json([]);
      if (path === "/users/dev") return Response.json({ login: "dev" });
      throw new Error("Unexpected upstream URL");
    });
    expect(
      await createVerificationFetchers(fetchHttp).githubLinkSources("dev"),
    ).toEqual([undefined, undefined, null]);
    expect(fetchHttp).toHaveBeenCalledTimes(3);
  });
});

const prefix = `verification-${randomUUID().slice(0, 12)}`;
const handle = (label: string) => `${prefix}-${label}`;
const labelGithub = ["cross", "conflict-cross", "stale-cross"];
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: handle(label),
    email: `${handle(label)}@example.test`,
    name: null,
    ...(labelGithub.includes(label)
      ? { verifiedGithubHandle: handle(label), githubProviderId: label }
      : {}),
  }),
});
const profileFields =
  vi.fn<
    (platform: TokenPlatform, handle: string) => Promise<string[] | null>
  >();
const githubLinkSources = vi.fn<(handle: string) => Promise<string[]>>();
const app = express();
app.use(requestId, express.json());
app.use(
  "/api/v1/candidate",
  createCandidateRouter(auth, { profileFields, githubLinkSources }),
);
app.use(errorHandler);

const path = "/api/v1/candidate/platforms";
const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const listResponse = ApiSuccessResponseSchema(PlatformAccountSchema.array());
const challengeResponse = ApiSuccessResponseSchema(
  PlatformVerificationChallengeSchema,
);
const authorization = (label: string) =>
  ["Authorization", `Bearer ${label}`] as const;

function link(label: string, platform: Platform, linkedHandle = handle(label)) {
  return request(app)
    .put(path)
    .set(...authorization(label))
    .send({ platform, handle: linkedHandle });
}

function post(label: string, endpoint: string, body?: object) {
  const req = request(app)
    .post(`${path}/${endpoint}`)
    .set(...authorization(label));
  return body ? req.send(body) : req;
}

function accountData(response: request.Response) {
  expect(response.status).toBe(200);
  return accountResponse.parse(response.body).data;
}

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const { error } = ApiErrorResponseSchema.parse(response.body);
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers["x-request-id"]);
  return error;
}

async function issue(label: string, platform: Platform) {
  const response = await post(label, `${platform}/challenge`);
  expect(response.status).toBe(200);
  return challengeResponse.parse(response.body).data;
}

describe("candidate verification API", () => {
  beforeAll(async () => {
    await Promise.all(
      [
        "token",
        "invalid",
        "cross",
        "unverified",
        "owner",
        "duplicate",
        "conflict-cross",
        "stale",
        "stale-cross",
        "recruiter",
      ].map((label) =>
        prisma.user.create({
          data: {
            clerkUserId: handle(label),
            email: `${handle(label)}@example.test`,
            ...(label === "token" && {
              notificationPreferences: {
                create: { platformVerificationUpdates: true },
              },
            }),
            ...(label === "recruiter"
              ? { role: "recruiter", recruiterProfile: { create: {} } }
              : { candidateProfile: { create: {} } }),
          },
        }),
      ),
    );
  });

  afterAll(async () => {
    const where = { clerkUserId: { startsWith: prefix } };
    await prisma.auditLog.deleteMany({ where: { actor: where } });
    await prisma.user.deleteMany({ where });
    await prisma.$disconnect();
    await pool.end();
  });

  it.each(tokenPlatforms)(
    "issues and consumes a %s token",
    async (platform) => {
      const initial = accountData(await link("token", platform));
      const old = await issue("token", platform);
      const challenge = await issue("token", platform);
      expect(PLATFORM_METADATA[platform].supportsOwnershipVerification).toBe(
        true,
      );
      expect(challenge.verificationToken).toMatch(/^devrank-[a-f0-9]{32}$/);
      expect(challenge.verificationToken).not.toBe(old.verificationToken);
      expect(Date.parse(challenge.expiresAt) - Date.now()).toBeGreaterThan(
        29 * 60_000,
      );
      expect(challenge.handle).toBe(initial.handle);
      profileFields.mockResolvedValueOnce([
        `Verified [${challenge.verificationToken}]`,
      ]);
      const confirmed = accountData(
        await post("token", `${platform}/verify`, {
          verificationToken: challenge.verificationToken,
        }),
      );
      expect(profileFields).toHaveBeenLastCalledWith(platform, initial.handle);
      expect(confirmed).toMatchObject({
        id: initial.id,
        isVerified: true,
        verifiedAt: expect.any(String),
        verificationToken: null,
        verificationExpiresAt: null,
      });
      expect(accountData(await post("token", `${platform}/verify`))).toEqual(
        confirmed,
      );
      const verification = await prisma.auditLog.findMany({
        where: { entityId: initial.id, action: "candidate.platform_verified" },
      });
      expect(verification).toHaveLength(1);
      expect(
        await prisma.notificationOutbox.findMany({
          where: {
            eventKey: "platformVerified:" + verification[0].id,
            user: { clerkUserId: handle("token") },
          },
          select: { kind: true, reference: true },
        }),
      ).toEqual([{ kind: "platformVerified", reference: null }]);
      expect(
        await prisma.auditLog.count({
          where: {
            entityId: initial.id,
            action: "candidate.platform_verification_challenged",
          },
        }),
      ).toBe(2);
    },
  );

  it("gives actionable verification errors, preserves the challenge on failure, and supports renewal", async () => {
    const initial = accountData(await link("invalid", "codeforces"));
    expect(
      expectError(
        await post("invalid", "codeforces/verify"),
        400,
        "VALIDATION_ERROR",
      ),
    ).toMatchObject({
      details: { reason: "challenge_required" },
      message: expect.stringContaining("Get a verification token"),
    });
    const challenge = await issue("invalid", "codeforces");
    const mismatch = await post("invalid", "codeforces/verify", {
      verificationToken: "incorrect-private-token",
    });
    expect(expectError(mismatch, 400, "VALIDATION_ERROR")).toMatchObject({
      details: { reason: "challenge_mismatch" },
      message: expect.stringContaining("Renew the challenge"),
    });
    expect(mismatch.text).not.toContain("incorrect-private-token");
    profileFields.mockResolvedValueOnce([
      `prefix-${challenge.verificationToken}`,
      `${challenge.verificationToken}123`,
    ]);
    expect(
      expectError(
        await post("invalid", "codeforces/verify"),
        400,
        "VALIDATION_ERROR",
      ),
    ).toMatchObject({
      details: { reason: "token_not_found" },
      message: expect.stringContaining("public Codeforces first or last name"),
    });
    profileFields.mockRejectedValueOnce(
      new Error("Bearer private-provider-token"),
    );
    const upstream = await post("invalid", "codeforces/verify");
    expect(expectError(upstream, 502, "EXTERNAL_SERVICE_ERROR")).toMatchObject({
      details: {
        reason: "upstream_unavailable",
        upstreamReason: "network_error",
      },
      message: expect.stringContaining("Try again shortly"),
    });
    expect(upstream.text).not.toContain("private-provider-token");
    profileFields.mockResolvedValueOnce(null);
    expect(
      expectError(await post("invalid", "codeforces/verify"), 404, "NOT_FOUND"),
    ).toMatchObject({
      details: { reason: "profile_unavailable", upstreamReason: "not_found" },
      message: expect.stringContaining("Check that the linked handle"),
    });
    expect(
      await prisma.platformAccount.findUniqueOrThrow({
        where: { id: initial.id },
      }),
    ).toMatchObject({
      isVerified: false,
      verificationToken: challenge.verificationToken,
    });
    await prisma.platformAccount.update({
      where: { id: initial.id },
      data: { verificationExpiresAt: new Date(0) },
    });
    const expired = await post("invalid", "codeforces/verify");
    expect(expectError(expired, 400, "VALIDATION_ERROR")).toMatchObject({
      details: { reason: "challenge_expired" },
      message: expect.stringContaining("replace the old token"),
    });
    expect(expired.text).not.toContain(challenge.verificationToken);
    const renewed = await issue("invalid", "codeforces");
    expect(renewed.verificationToken).not.toBe(challenge.verificationToken);
    profileFields.mockResolvedValueOnce([renewed.verificationToken]);
    expect(
      accountData(await post("invalid", "codeforces/verify")).isVerified,
    ).toBe(true);
    expect(
      expectError(
        await post("invalid", "codeforces/challenge"),
        409,
        "CONFLICT",
      ),
    ).toMatchObject({
      details: { reason: "already_verified" },
      message: expect.stringContaining("already linked and verified"),
    });
  });

  it("rejects an unlinked account, invalid platform, and unsupported direct challenge", async () => {
    expectError(await post("invalid", "gfg/challenge"), 404, "NOT_FOUND");
    expectError(await post("invalid", "gfg/verify"), 404, "NOT_FOUND");
    expectError(
      await post("invalid", "missing/challenge"),
      400,
      "VALIDATION_ERROR",
    );
    accountData(await link("invalid", "gfg"));
    expect(
      expectError(
        await post("invalid", "gfg/challenge"),
        400,
        "VALIDATION_ERROR",
      ),
    ).toMatchObject({
      details: { reason: "ownership_unavailable" },
      message: expect.stringContaining("enter self-reported stats"),
    });
  });

  it("records all eight one-sided GitHub cross-links and ignores off-domain or mismatched links", async () => {
    const linkedPlatforms: Platform[] = [
      "leetcode",
      "codeforces",
      "codewars",
      "atcoder",
      "gfg",
      "codechef",
      "gitlab",
      "hackerrank",
    ];
    expectError(await post("cross", "github/cross-links"), 404, "NOT_FOUND");
    expect(accountData(await link("cross", "github")).isVerified).toBe(true);
    for (const platform of linkedPlatforms)
      accountData(await link("cross", platform));
    const challenge = await issue("cross", "codeforces");

    githubLinkSources.mockRejectedValueOnce(
      new Error("private-github-details"),
    );
    const unavailable = await post("cross", "github/cross-links");
    expect(
      expectError(unavailable, 502, "EXTERNAL_SERVICE_ERROR"),
    ).toMatchObject({
      details: {
        reason: "upstream_unavailable",
        upstreamReason: "network_error",
      },
      message: expect.stringContaining("GitHub"),
    });
    expect(unavailable.text).not.toContain("private-github-details");
    githubLinkSources.mockResolvedValueOnce([
      "https://leetcode.com.evil.test/u/verification-cross",
      "https://codeforces.com/profile/different-user",
      `https://atcoder.jp/users/${handle("cross")}/projects`,
    ]);
    const unmatched = await post("cross", "github/cross-links");
    expect(unmatched.status).toBe(200);
    expect(listResponse.parse(unmatched.body).data).toEqual([]);

    const urls = linkedPlatforms.map((platform) =>
      PLATFORM_METADATA[platform].buildProfileUrl(handle("cross")),
    );
    githubLinkSources.mockResolvedValueOnce(
      urls.map((url) => `[Profile](${url})`),
    );
    const result = await post("cross", "github/cross-links");
    expect(result.status).toBe(200);
    const { data } = listResponse.parse(result.body);
    expect(githubLinkSources).toHaveBeenLastCalledWith(
      handle("cross"),
      expect.any(Function),
    );
    expect(data.map((account) => account.platform)).toEqual(linkedPlatforms);
    expect(
      data.every(
        (account) =>
          !account.isVerified &&
          account.ownershipStatus === "cross_referenced" &&
          account.crossReferencedAt &&
          !account.verifiedAt,
      ),
    ).toBe(true);
    expect(
      await prisma.platformAccount.findFirst({
        where: { verificationToken: challenge.verificationToken },
      }),
    ).not.toBeNull();
    expect(
      await prisma.auditLog.count({
        where: {
          entityId: { in: data.map(({ id }) => id) },
          action: "candidate.platform_cross_referenced",
        },
      }),
    ).toBe(8);
  });

  it("allows references and simultaneous challenges but grants only one case-insensitive claim", async () => {
    const owner = accountData(await link("owner", "codeforces"));
    const other = accountData(
      await link("duplicate", "codeforces", owner.handle.toUpperCase()),
    );
    await link("conflict-cross", "github").expect(200);
    await link("conflict-cross", "codeforces", owner.handle).expect(200);
    githubLinkSources.mockResolvedValueOnce([
      PLATFORM_METADATA.codeforces.buildProfileUrl(owner.handle),
    ]);
    const reference = listResponse.parse(
      (await post("conflict-cross", "github/cross-links").expect(200)).body,
    ).data[0];
    expect(reference).toMatchObject({
      isVerified: false,
      ownershipStatus: "cross_referenced",
    });
    const first = await issue("owner", "codeforces");
    const second = await issue("duplicate", "codeforces");
    profileFields.mockImplementation(async (_platform, linked) => [
      linked === owner.handle
        ? first.verificationToken
        : second.verificationToken,
    ]);
    const results = await Promise.all([
      post("owner", "codeforces/verify"),
      post("duplicate", "codeforces/verify"),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(
      results.find(({ status }) => status === 409)?.body.error.details.reason,
    ).toBe("duplicate_account");
    const winner = results[0].status === 200 ? owner : other;
    const challenger = results[0].status === 200 ? "duplicate" : "owner";
    const challenge = results[0].status === 200 ? second : first;
    await prisma.platformAccount.update({
      where: { id: winner.id },
      data: { proofExpiresAt: new Date(0) },
    });
    const expired = await request(app)
      .get(path)
      .set(...authorization(results[0].status === 200 ? "owner" : "duplicate"))
      .expect(200);
    expect(expired.body.data[0]).toMatchObject({
      isVerified: false,
      ownershipStatus: "expired",
    });
    profileFields.mockResolvedValueOnce([challenge.verificationToken]);
    await post(challenger, "codeforces/verify").expect(200);
    expect(
      await prisma.platformAccount.count({
        where: {
          platform: "codeforces",
          handle: { equals: owner.handle, mode: "insensitive" },
          isVerified: true,
        },
      }),
    ).toBe(1);
    profileFields.mockReset();
  });

  it.each(["leetcode", "gfg", "codechef"] as const)(
    "offers linking but no challenge for %s",
    async (platform) => {
      expect(accountData(await link("unverified", platform))).toMatchObject({
        ownershipStatus: "linked",
        collectionMethod: "manual_entry",
      });
      const checks = profileFields.mock.calls.length;
      for (const action of ["challenge", "verify"]) {
        expect(
          expectError(
            await post("unverified", `${platform}/${action}`),
            400,
            "VALIDATION_ERROR",
          ),
        ).toMatchObject({ details: { reason: "ownership_unavailable" } });
      }
      expect(profileFields.mock.calls).toHaveLength(checks);
    },
  );

  it("rejects stale GitHub evidence if the verified source changes during the scan", async () => {
    await link("stale-cross", "github").expect(200);
    const target = accountData(await link("stale-cross", "codechef"));
    githubLinkSources.mockImplementationOnce(async () => {
      await link("stale-cross", "github", handle("new-source")).expect(200);
      return [PLATFORM_METADATA.codechef.buildProfileUrl(target.handle)];
    });
    expectError(
      await post("stale-cross", "github/cross-links"),
      409,
      "CONFLICT",
    );
    expect(
      (
        await prisma.platformAccount.findUniqueOrThrow({
          where: { id: target.id },
        })
      ).isVerified,
    ).toBe(false);
  });

  it("rejects stale token evidence if a linked handle changes during the lookup", async () => {
    await link("stale", "codewars").expect(200);
    const challenge = await issue("stale", "codewars");
    profileFields.mockImplementationOnce(async () => {
      await link("stale", "codewars", handle("changed")).expect(200);
      return [challenge.verificationToken];
    });
    expectError(await post("stale", "codewars/verify"), 409, "CONFLICT");
  });

  it("requires a verified GitHub account and candidate access", async () => {
    await link("unverified", "github").expect(200);
    expectError(
      await post("unverified", "github/cross-links"),
      403,
      "FORBIDDEN",
    );
    for (const endpoint of [
      "github/challenge",
      "github/verify",
      "github/cross-links",
    ]) {
      expectError(await post("recruiter", endpoint), 403, "FORBIDDEN");
    }
  });
});
