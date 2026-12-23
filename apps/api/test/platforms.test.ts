import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  DeleteCandidateProfileResponseSchema,
  DeletePlatformAccountResponseSchema,
  PLATFORM_METADATA,
  PlatformAccountSchema,
  type Platform,
} from "@devrank/contracts";
import { prisma, pool } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createAuthRouter } from "../src/routes/auth";
import { createCandidateRouter } from "../src/routes/candidate";
import { platformWriteError } from "../src/services/platformAccounts";
import { normalizePlatformAccount } from "../src/services/platformNormalizer";

const examples: [Platform, string, string][] = [
  ["gitlab", "lab_dev", "https://gitlab.com/lab_dev"],
  ["hackerrank", "rank_dev", "https://www.hackerrank.com/profile/rank_dev"],
  ["github", "GitHubDev", "https://github.com/GitHubDev"],
  ["leetcode", "leet_dev", "https://leetcode.com/u/leet_dev"],
  ["codeforces", "CF.Dev", "https://codeforces.com/profile/CF.Dev"],
  ["codewars", "kata-dev", "https://www.codewars.com/users/kata-dev"],
  ["atcoder", "AtCoder_dev", "https://atcoder.jp/users/AtCoder_dev"],
  ["gfg", "gfg_dev", "https://www.geeksforgeeks.org/user/gfg_dev/"],
  ["codechef", "chef_dev", "https://www.codechef.com/users/chef_dev"],
];

describe("platform normalizer", () => {
  it.each(examples)(
    "normalizes %s handles and profile URLs",
    (platform, handle, profileUrl) => {
      expect(normalizePlatformAccount(platform, ` ${handle} `)).toEqual({
        handle,
        profileUrl,
      });
      const link = new URL(profileUrl);
      link.protocol = "http:";
      link.hostname = link.hostname.replace(/^www\./, "");
      link.search = "?ref=share";
      link.hash = "#profile";
      expect(normalizePlatformAccount(platform, link.href)).toEqual({
        handle,
        profileUrl,
      });
    },
  );

  it.each([
    "https://github.com.example.test/dev",
    "https://github.com/dev/project",
    "https://github.com/bad/../dev",
    "https://github.com/%2e%2e/dev",
    "https://github.com/dev%2Fproject",
    "https://github.com/%bad",
    "https://someone@github.com/dev",
    "https://github.com:8443/dev",
    "https://github.com/%20dev",
    "https://github.com/",
    "dev name",
    "hello..world",
  ])("rejects an invalid GitHub handle or URL (%s)", (value) => {
    expect(() => normalizePlatformAccount("github", value)).toThrow();
  });
});

const prefix = `platforms-${randomUUID()}-`;
const githubHandle = `oauth-${randomUUID().slice(0, 12)}`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: prefix + label,
    email: `${prefix}${label}@example.test`,
    name: null,
    ...(label === "oauth"
      ? {
          updatedAtMs: 100,
          gitlab: {
            handle: "lab_user",
            providerId: "123456",
            externalAccountId: "eac_lab",
          },
          verifiedGithubHandle: githubHandle,
          githubProviderId: "fixture-github",
        }
      : {}),
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/api/v1/candidate", createCandidateRouter(auth));
app.use("/api/v1/auth", createAuthRouter(auth));
app.use(errorHandler);

const platformPath = "/api/v1/candidate/platforms";
const profilePath = "/api/v1/candidate/profile";
const accountResponse = ApiSuccessResponseSchema(PlatformAccountSchema);
const accountsResponse = ApiSuccessResponseSchema(
  PlatformAccountSchema.array(),
);

function link(label: string, input: unknown) {
  return request(app)
    .put(platformPath)
    .set("Authorization", `Bearer ${label}`)
    .send(input as object);
}
function list(label: string) {
  return request(app).get(platformPath).set("Authorization", `Bearer ${label}`);
}
function manual(label: string, platform: string, stats: object) {
  return request(app)
    .post(`${platformPath}/${platform}/manual`)
    .set("Authorization", `Bearer ${label}`)
    .send(stats);
}
function remove(label: string, platform: string) {
  return request(app)
    .delete(`${platformPath}/${platform}`)
    .set("Authorization", `Bearer ${label}`);
}
function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(ApiErrorResponseSchema.parse(response.body).error.code).toBe(code);
}
function accountFrom(response: request.Response) {
  expect(response.status).toBe(200);
  const parsed = accountResponse.parse(response.body);
  expect(response.body).toEqual(parsed);
  expect(parsed.requestId).toBe(response.headers["x-request-id"]);
  return parsed.data;
}

describe("candidate platform API", () => {
  beforeAll(async () => {
    await Promise.all(
      [
        "links",
        "owner",
        "other",
        "reset",
        "oauth",
        "manual",
        "remove",
        "deactivate",
        "admin",
        "recruiter",
      ].map(async (label) =>
        prisma.user.create({
          data: {
            clerkUserId: prefix + label,
            email: `${prefix}${label}@example.test`,
            ...(label === "admin"
              ? { role: "admin" }
              : label === "recruiter"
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

  it("binds only matching GitLab OAuth identities and drops proof on unlink", async () => {
    const platform = "gitlab";
    expect(
      accountFrom(await link("oauth", { platform, handle: "different" }))
        .isVerified,
    ).toBe(false);
    const verified = accountFrom(
      await link("oauth", { platform, handle: "lab_user" }),
    );
    expect(verified.isVerified).toBe(true);
    expect(
      (await manual("oauth", platform, { problemsSolved: 5 })).status,
    ).toBe(400);
    expect((await remove("oauth", platform)).status).toBe(200);
    expect(
      accountFrom(await link("other", { platform, handle: "lab_user" }))
        .isVerified,
    ).toBe(false);
    await remove("other", platform);
  });
  it("clears the previous GitLab sync when a username changes numeric owner", async () => {
    const input = { platform: "gitlab", handle: "lab_user" };
    const { id } = accountFrom(await link("oauth", input));
    const previous = await prisma.platformAccount.update({
      where: { id },
      data: { providerId: "987654", lastSyncedAt: new Date() },
    });
    const current = accountFrom(await link("oauth", input));
    expect(current).toMatchObject({ isVerified: true, lastSyncedAt: null });
    const row = await prisma.platformAccount.findUniqueOrThrow({
      where: { id },
    });
    expect(row.providerId).toBe("123456");
    expect(row.proofId).not.toBe(previous.proofId);
    await remove("oauth", "gitlab");
  });
  it("rotates legacy GitLab proof once on an explicit connection check", async () => {
    const input = { platform: "gitlab", handle: "lab_user" };
    const { id } = accountFrom(await link("oauth", input));
    const where = { id };
    const previous = await prisma.platformAccount.update({
      where,
      data: { clerkExternalAccountId: null, lastSyncedAt: new Date() },
    });
    expect(accountFrom(await link("oauth", input)).lastSyncedAt).toBeNull();
    const renewed = await prisma.platformAccount.findUniqueOrThrow({ where });
    expect(renewed.clerkExternalAccountId).toBe("eac_lab");
    expect(renewed.proofId).not.toBe(previous.proofId);
    accountFrom(await link("oauth", input));
    expect(
      (await prisma.platformAccount.findUniqueOrThrow({ where })).proofId,
    ).toBe(renewed.proofId);
    await remove("oauth", "gitlab");
  });
  it("rejects a GitLab link authenticated before a newer disconnect", async () => {
    const subject = prefix + "oauth";
    await prisma.clerkSyncState.create({
      data: { subject, updatedAtMs: 101n },
    });
    try {
      expect(
        (await link("oauth", { platform: "gitlab", handle: "lab_user" }))
          .status,
      ).toBe(409);
    } finally {
      await prisma.clerkSyncState.delete({ where: { subject } });
    }
  });
  it("stores private HackerRank claims without elevating ownership", async () => {
    const platform = "hackerrank";
    await link("other", { platform, handle: "lab_user", isVerified: true });
    const stats = {
      problemsSolved: 12,
      sqlBadge: "Gold",
      languageSkills: "Java",
      certifications: "SQL Basic",
    };
    expect(accountFrom(await manual("other", platform, stats))).toMatchObject({
      manualStats: stats,
      isVerified: false,
      collectionMethod: "manual_entry",
    });
    expect(
      (
        await link("other", {
          platform: "codeforces",
          handle: "rank",
          manualStats: stats,
        })
      ).status,
    ).toBe(400);
    expect((await manual("other", "codeforces", stats)).status).toBe(400);
    await remove("other", platform);
  });
  it.each(examples)(
    "links %s by handle and URL and lists the account",
    async (platform, handle, profileUrl) => {
      const first = accountFrom(await link("links", { platform, handle }));
      expect(first).toMatchObject({
        platform,
        handle,
        profileUrl,
        isVerified: false,
        manualStats: null,
        collectionMethod: PLATFORM_METADATA[platform].defaultCollectionMethod,
      });
      const second = accountFrom(
        await link("links", { platform, handle: profileUrl, profileUrl }),
      );
      expect(second.id).toBe(first.id);
      const result = await list("links");
      expect(result.status).toBe(200);
      expect(accountsResponse.parse(result.body).data).toContainEqual(second);
      expect(
        await prisma.auditLog.count({
          where: { entityId: first.id, action: "candidate.platform_linked" },
        }),
      ).toBe(2);
      expect(
        accountsResponse.parse((await list("other")).body).data,
      ).not.toContainEqual(second);
    },
  );

  it.each([
    { platform: "unknown", handle: "dev" },
    { platform: "github", handle: "https://leetcode.com/u/dev" },
    {
      platform: "github",
      handle: "dev",
      profileUrl: "https://github.com/another",
    },
    {
      platform: "github",
      handle: "dev",
      profileUrl: "https://example.test/dev",
    },
    { platform: "leetcode", handle: "https://leetcode.com/problems/two-sum" },
    { platform: "atcoder", handle: "with spaces" },
    { platform: "gfg", handle: "dev", manualStats: { problemsSolved: -1 } },
  ])("rejects invalid link input %j", async (input) => {
    expectError(await link("links", input), 400, "VALIDATION_ERROR");
  });

  it.each([
    [
      { platform: "atcoder", handle: "with spaces" },
      "invalid_handle",
      "letters, numbers",
    ],
    [
      { platform: "unknown-private", handle: "dev" },
      "unsupported_platform",
      "Linked accounts",
    ],
    [
      {
        platform: "github",
        handle: "https://dev:private-password@github.com/dev",
      },
      "invalid_profile_url",
      "https://github.com/your-handle",
    ],
    [
      {
        platform: "github",
        handle: "dev",
        profileUrl: "https://github.com/another",
      },
      "profile_url_mismatch",
      "same account",
    ],
  ])("gives safe link guidance for %j", async (input, reason, guidance) => {
    const result = await link("links", input);
    expectError(result, 400, "VALIDATION_ERROR");
    expect(result.body.error).toMatchObject({
      details: { reason },
      message: expect.stringContaining(guidance),
      requestId: result.headers["x-request-id"],
    });
    expect(result.text).not.toMatch(/private-password|unknown-private/);
  });

  it("serializes concurrent links to the same candidate and platform", async () => {
    const [first, second] = await Promise.all([
      link("other", { platform: "codewars", handle: "first-concurrent" }),
      link("other", { platform: "codewars", handle: "second-concurrent" }),
    ]);
    const accounts = [accountFrom(first), accountFrom(second)];
    expect(accounts[0].id).toBe(accounts[1].id);
    const listed = accountsResponse.parse((await list("other")).body).data;
    expect(
      listed.filter((account) => account.platform === "codewars"),
    ).toHaveLength(1);
    expect(
      await prisma.auditLog.count({
        where: {
          entityId: accounts[0].id,
          action: "candidate.platform_linked",
        },
      }),
    ).toBe(2);
  });

  it("allows matching unverified accounts and rejects a duplicate verified handle", async () => {
    const handle = `verified_${randomUUID().slice(0, 8)}`;
    const owner = accountFrom(
      await link("owner", { platform: "leetcode", handle }),
    );
    const other = accountFrom(
      await link("other", {
        platform: "leetcode",
        handle: handle.toUpperCase(),
      }),
    );
    await prisma.platformAccount.update({
      where: { id: owner.id },
      data: {
        isVerified: true,
        verifiedAt: new Date(),
        proofId: randomUUID(),
        proofSource: "challenge",
        proofExpiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    expect(
      accountFrom(await link("other", { platform: "leetcode", handle }))
        .isVerified,
    ).toBe(false);
    await expect(
      prisma.platformAccount
        .update({
          where: { id: other.id },
          data: { isVerified: true },
        })
        .catch((error: unknown) => {
          throw platformWriteError(error);
        }),
    ).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
      reason: "duplicate_account",
    });
    expect(
      accountFrom(await link("owner", { platform: "leetcode", handle }))
        .isVerified,
    ).toBe(true);
    expect(
      accountFrom(
        await link("other", {
          platform: "leetcode",
          handle: handle.replace("_", "-"),
        }),
      ).isVerified,
    ).toBe(false);
  });

  it("clears the old verification, manual stats, and sync state on handle change", async () => {
    const account = accountFrom(
      await link("reset", {
        platform: "codeforces",
        handle: "oldHandle",
        manualStats: { problemsSolved: 42 },
      }),
    );
    const now = new Date();
    await prisma.platformAccount.update({
      where: { id: account.id },
      data: {
        isVerified: true,
        verifiedAt: now,
        proofId: randomUUID(),
        proofSource: "challenge",
        proofExpiresAt: new Date(Date.now() + 86_400_000),
        verificationToken: "existing-token",
        verificationExpiresAt: now,
        lastSyncedAt: now,
      },
    });
    const same = accountFrom(
      await link("reset", { platform: "codeforces", handle: "oldHandle" }),
    );
    expect(same).toMatchObject({
      isVerified: true,
      verificationToken: "existing-token",
      manualStats: { problemsSolved: 42 },
      collectionMethod: "hybrid",
    });
    const changed = accountFrom(
      await link("reset", { platform: "codeforces", handle: "newHandle" }),
    );
    expect(changed).toMatchObject({
      id: account.id,
      handle: "newHandle",
      isVerified: false,
      verifiedAt: null,
      verificationToken: null,
      verificationExpiresAt: null,
      lastSyncedAt: null,
      manualStats: null,
      collectionMethod: "auto_fetched",
    });
  });

  it("preserves OAuth verification for the matching GitHub handle and resets it for a different handle", async () => {
    const initial = accountFrom(
      await link("oauth", { platform: "github", handle: githubHandle }),
    );
    expect(initial.isVerified).toBe(true);
    expect(initial.verifiedAt).not.toBeNull();
    const same = accountFrom(
      await link("oauth", {
        platform: "github",
        handle: `https://github.com/${githubHandle.toUpperCase()}`,
      }),
    );
    expect(same).toMatchObject({
      isVerified: true,
      verifiedAt: initial.verifiedAt,
    });
    const changed = accountFrom(
      await link("oauth", { platform: "github", handle: "different-dev" }),
    );
    expect(changed).toMatchObject({ isVerified: false, verifiedAt: null });
  });

  it.each([
    ["leetcode", "manual_entry"],
    ["codechef", "manual_entry"],
  ] as const)(
    "persists %s fallback with collection method %s",
    async (platform, collectionMethod) => {
      const account = accountFrom(
        await link("manual", { platform, handle: "fallback-dev" }),
      );
      expectError(
        await manual("manual", platform, { problemsSolved: 50001 }),
        400,
        "VALIDATION_ERROR",
      );
      const manualStats = {
        problemsSolved: 120,
        easySolved: 60,
        contestRating: 1510,
      };
      const updated = accountFrom(
        await manual("manual", platform, manualStats),
      );
      expect(updated).toMatchObject({
        id: account.id,
        manualStats,
        collectionMethod,
      });
      expect(
        accountsResponse.parse((await list("manual")).body).data,
      ).toContainEqual(updated);
      expect(
        await prisma.auditLog.count({
          where: {
            entityId: updated.id,
            action: "candidate.platform_manual_stats_updated",
          },
        }),
      ).toBe(1);
    },
  );

  it("validates path platforms and returns 404 for unlinked accounts", async () => {
    expectError(
      await manual("remove", "unknown", { problemsSolved: 1 }),
      400,
      "VALIDATION_ERROR",
    );
    expectError(await remove("remove", "unknown"), 400, "VALIDATION_ERROR");
    expectError(
      await manual("remove", "gfg", { problemsSolved: 1 }),
      404,
      "NOT_FOUND",
    );
  });

  it("deletes only the caller's linked account, logs the deletion and returns 404 on retry", async () => {
    const account = accountFrom(
      await link("remove", { platform: "atcoder", handle: "unlink-dev" }),
    );
    const isolated = accountFrom(
      await link("owner", { platform: "atcoder", handle: "unlink-dev" }),
    );
    const response = await remove("remove", "atcoder");
    expect(response.status).toBe(200);
    expect(
      ApiSuccessResponseSchema(DeletePlatformAccountResponseSchema).parse(
        response.body,
      ).data,
    ).toEqual({ deleted: true, platform: "atcoder" });
    expect(accountsResponse.parse((await list("remove")).body).data).toEqual(
      [],
    );
    expect(
      accountsResponse.parse((await list("owner")).body).data,
    ).toContainEqual(isolated);
    expect(
      await prisma.auditLog.count({
        where: { entityId: account.id, action: "candidate.platform_deleted" },
      }),
    ).toBe(1);
    expectError(await remove("remove", "atcoder"), 404, "NOT_FOUND");
  });

  it.each(["admin", "recruiter", "incomplete"])(
    "forbids %s from using candidate platform routes",
    async (label) => {
      expectError(await list(label), 403, "FORBIDDEN");
      expectError(
        await link(label, { platform: "github", handle: "dev" }),
        403,
        "FORBIDDEN",
      );
      expectError(
        await manual(label, "github", { problemsSolved: 5 }),
        403,
        "FORBIDDEN",
      );
      expectError(await remove(label, "github"), 403, "FORBIDDEN");
      expectError(
        await request(app)
          .delete(profilePath)
          .set("Authorization", `Bearer ${label}`),
        403,
        "FORBIDDEN",
      );
    },
  );

  it("deletes the candidate profile and its platform accounts and consents, retaining the user", async () => {
    const account = accountFrom(
      await link("deactivate", {
        platform: "github",
        handle: "deactivate-dev",
      }),
    );
    const consent = await prisma.candidateConsent.create({
      data: {
        candidateProfileId: account.candidateProfileId,
        purpose: "recruiter_discovery",
        granted: true,
        policyVersion: "1.0.0",
      },
    });
    const response = await request(app)
      .delete(profilePath)
      .set("Authorization", "Bearer deactivate");
    expect(response.status).toBe(200);
    expect(
      ApiSuccessResponseSchema(DeleteCandidateProfileResponseSchema).parse(
        response.body,
      ).data,
    ).toEqual({ deleted: true, id: account.candidateProfileId });
    expect(
      await prisma.platformAccount.findUnique({ where: { id: account.id } }),
    ).toBeNull();
    expect(
      await prisma.candidateConsent.findUnique({ where: { id: consent.id } }),
    ).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({
      where: { clerkUserId: prefix + "deactivate" },
      include: { candidateProfile: true },
    });
    expect(user.candidateProfile).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: {
          actorUserId: user.id,
          entityId: account.candidateProfileId,
          action: "candidate.profile_deleted",
        },
      }),
    ).toBe(1);
    expectError(await list("deactivate"), 403, "FORBIDDEN");
    expect(
      (
        await request(app)
          .post("/api/v1/auth/developer")
          .set("Authorization", "Bearer deactivate")
          .send({})
      ).status,
    ).toBe(200);
    expect(
      accountsResponse.parse((await list("deactivate")).body).data,
    ).toEqual([]);
  });
});
