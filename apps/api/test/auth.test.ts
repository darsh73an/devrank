import express from "express";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyToken } from "@clerk/backend";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  createRequireAuth,
  requireAuth,
  requireRole,
} from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createWebhooksRouter } from "../src/routes/webhooks";
import { createAuthRouter } from "../src/routes/auth";
import { prisma, pool } from "../src/db";
import type { AuthenticatedUser } from "../src/middleware/requestId";

const appWithAuth = (
  resolveToken: (
    token: string,
  ) => Promise<{ userId: string; email: string | null; name: string | null }>,
) => {
  const app = express();
  app.use(requestId);
  app.get(
    "/protected",
    createRequireAuth({
      resolveToken,
      syncUser: async (identity) => ({
        id: "user_1",
        clerkUserId: identity.userId,
        email: identity.email,
        name: identity.name,
        role: "candidate",
        onboardingComplete: false,
      }),
    }),
    (_req, res) => res.json({ success: true }),
  );
  app.get(
    "/recruiter",
    createRequireAuth({
      resolveToken,
      syncUser: async (identity) => ({
        id: "user_1",
        clerkUserId: identity.userId,
        email: identity.email,
        name: identity.name,
        role: "candidate",
        onboardingComplete: true,
      }),
    }),
    requireRole("recruiter", "admin"),
    (_req, res) => res.json({ success: true }),
  );
  app.use(errorHandler);
  return app;
};

describe("auth middleware", () => {
  const resolver = vi.fn(async (token: string) => {
    if (token !== "valid")
      throw Object.assign(new Error("bad token"), { status: 401 });
    return { userId: "clerk_1", email: "dev@example.test", name: "Dev" };
  });

  afterEach(() => resolver.mockClear());

  it.each([undefined, "invalid"])(
    "rejects missing or invalid bearer tokens (%s)",
    async (token) => {
      const app = appWithAuth(resolver);
      let call = request(app).get("/protected");
      if (token) call = call.set("Authorization", `Bearer ${token}`);
      const response = await call;
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({
        success: false,
        error: { code: "UNAUTHORIZED" },
      });
      expect(response.headers["x-request-id"]).toBe(
        response.body.error.requestId,
      );
    },
  );

  it("reports an unreachable account database as a sanitized, traceable 503", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const lookup = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(
      Object.assign(new Error("private database connection details"), {
        code: "P1001",
      }),
    );
    try {
      const app = express();
      app.use(requestId);
      app.use(
        "/api/v1/auth",
        createAuthRouter(createRequireAuth({ resolveToken: resolver })),
      );
      app.use(errorHandler);
      const response = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer valid");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        success: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "DevRank is temporarily unavailable. Try again shortly.",
          requestId: response.headers["x-request-id"],
        },
      });
      expect(log).toHaveBeenCalledWith("API request failed", {
        requestId: response.body.error.requestId,
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        prismaCode: "P1001",
      });
    } finally {
      lookup.mockRestore();
      log.mockRestore();
    }
  });

  it("rejects a candidate on recruiter-only routes", async () => {
    const response = await request(appWithAuth(resolver))
      .get("/recruiter")
      .set("Authorization", "Bearer valid");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });
});

it("rejects signed pending sessions and expired sessions at the API boundary", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwtKey = publicKey.export({ type: "spki", format: "pem" }).toString();
  const origin = "https://fixture.example.test";
  const now = Math.floor(Date.now() / 1000);
  function token(claims: { exp: number; sts?: string }) {
    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const body =
      encode({ alg: "RS256", typ: "JWT", kid: "fixture" }) +
      "." +
      encode({
        sub: "user_fixture",
        sid: "sess_fixture",
        azp: origin,
        iat: now - 120,
        nbf: now - 120,
        ...claims,
      });
    return (
      body +
      "." +
      sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")
    );
  }
  vi.stubEnv("CLERK_JWT_KEY", jwtKey);
  vi.stubEnv("CLERK_AUTHORIZED_PARTIES", origin);
  vi.stubEnv("CLERK_SECRET_KEY", "");
  try {
    const app = express();
    app.use(requestId);
    app.get("/", requireAuth, (_req, res) => res.sendStatus(204));
    app.use(errorHandler);
    const pending = token({ exp: now + 60, sts: "pending" });
    expect(
      await verifyToken(pending, { jwtKey, authorizedParties: [origin] }),
    ).toMatchObject({ sts: "pending" });
    for (const bearer of [pending, token({ exp: now - 60 })])
      await request(app)
        .get("/")
        .set("Authorization", "Bearer " + bearer)
        .expect(401);
  } finally {
    vi.unstubAllEnvs();
  }
});

describe("Clerk webhook verification", () => {
  it("rejects invalid signatures with the standard error envelope", async () => {
    process.env.CLERK_WEBHOOK_SECRET = "whsec_test";
    const app = express();
    app.use(requestId, express.json());
    app.use(
      "/api/v1/webhooks",
      createWebhooksRouter(() => {
        throw new Error("invalid signature");
      }),
    );
    app.use(errorHandler);
    const response = await request(app)
      .post("/api/v1/webhooks/clerk")
      .send({ type: "user.updated", data: {} });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("auth onboarding routes", () => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const userIds: string[] = [];
  const tokens: string[] = [];
  function routeApp(authUser: AuthenticatedUser) {
    const app = express();
    app.use(requestId, express.json());
    app.use(
      "/api/v1/auth",
      createAuthRouter((_req, _res, next) => {
        _req.authUser = authUser;
        next();
      }),
    );
    app.use(errorHandler);
    return app;
  }
  async function newUser(label: string, email: string) {
    const user = await prisma.user.create({
      data: { clerkUserId: `auth-test-${suffix}-${label}`, email },
    });
    userIds.push(user.id);
    return {
      id: user.id,
      clerkUserId: user.clerkUserId,
      email: user.email,
      name: null,
      role: "candidate" as const,
      onboardingComplete: false,
    };
  }

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.recruiterInvitation.deleteMany({
      where: { token: { in: tokens } },
    });
    await prisma.$disconnect();
    await pool.end();
  });

  it("never rebinds an existing account to a new Clerk subject with the same email", async () => {
    const owner = await newUser(
      "email-collision",
      `collision-${suffix}@example.test`,
    );
    await prisma.user.update({
      where: { id: owner.id },
      data: { role: "admin" },
    });
    const otherSubject = `other-${suffix}`;
    const app = express();
    app.use(requestId);
    app.use(
      "/api/v1/auth",
      createAuthRouter(
        createRequireAuth({
          resolveToken: async () => ({
            userId: otherSubject,
            email: owner.email,
            name: "Other",
          }),
        }),
      ),
    );
    app.use(errorHandler);

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer verified");
    expect(response.status).toBe(409);
    expect(
      await prisma.user.findUnique({ where: { clerkUserId: otherSubject } }),
    ).toBeNull();
    expect(
      await prisma.user.findUnique({ where: { id: owner.id } }),
    ).toMatchObject({
      clerkUserId: owner.clerkUserId,
      role: "admin",
    });
  });

  it("removes the role selection endpoint", async () => {
    const account = await newUser(
      "no-selection",
      `no-role-${suffix}@example.test`,
    );
    expect(
      (
        await request(routeApp(account))
          .post("/api/v1/auth/role")
          .send({ role: "recruiter" })
      ).status,
    ).toBe(404);
  });
  it("returns a newly synced user from /me and auto-verifies GitHub during candidate onboarding", async () => {
    const authUser = await newUser(
      "candidate",
      `candidate-${suffix}@example.test`,
    );
    const app = routeApp({
      ...authUser,
      verifiedGithubHandle: "octocat",
      githubProviderId: "fixture-octocat",
    });
    const before = await request(app).get("/api/v1/auth/me");
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({
      success: true,
      data: { onboardingComplete: false, candidateProfile: null },
    });

    const onboarded = await request(app).post("/api/v1/auth/developer");
    expect(onboarded.status).toBe(200);
    expect(onboarded.body.data).toMatchObject({
      onboardingComplete: true,
      candidateProfile: { id: expect.any(String) },
    });
    const github = await prisma.platformAccount.findFirst({
      where: { candidateProfile: { userId: authUser.id }, platform: "github" },
    });
    expect(github).toMatchObject({
      handle: "octocat",
      isVerified: true,
      collectionMethod: "auto_fetched",
    });
    const duplicate = await request(app).post("/api/v1/auth/developer");
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.candidateProfile.id).toBe(
      onboarded.body.data.candidateProfile.id,
    );
  });

  it("finishes onboarding when another profile has the same stable GitHub identity under an earlier handle", async () => {
    const first = await newUser(
      "first-github",
      `first-github-${suffix}@example.test`,
    );
    const second = await newUser(
      "second-github",
      `second-github-${suffix}@example.test`,
    );
    const verifiedGithubHandle = "claimed-fixture";
    await request(
      routeApp({
        ...first,
        verifiedGithubHandle,
        githubProviderId: "fixture-first",
      }),
    )
      .post("/api/v1/auth/developer")
      .expect(200);
    await request(
      routeApp({
        ...second,
        verifiedGithubHandle: "renamed-fixture",
        githubProviderId: "fixture-first",
      }),
    )
      .post("/api/v1/auth/developer")
      .expect(200);
    expect(
      await prisma.platformAccount.findFirstOrThrow({
        where: { candidateProfile: { userId: second.id }, platform: "github" },
      }),
    ).toMatchObject({
      handle: "renamed-fixture",
      isVerified: false,
      proofId: null,
    });
  });

  it("accepts a matching recruiter invitation once and rejects invalid, expired, or reused invitations", async () => {
    const authUser = await newUser(
      "recruiter",
      `recruiter-${suffix}@example.test`,
    );
    const validToken = `valid-${suffix}`;
    const expiredToken = `expired-${suffix}`;
    const usedToken = `used-${suffix}`;
    tokens.push(validToken, expiredToken, usedToken);
    const app = routeApp(authUser);
    const missing = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({ token: `missing-${suffix}` });
    expect(missing.status).toBe(403);
    await prisma.recruiterInvitation.create({
      data: {
        email: authUser.email!,
        companyName: "Old Co",
        token: expiredToken,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expired = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({ token: expiredToken });
    expect(expired.status).toBe(403);
    await prisma.recruiterInvitation.delete({ where: { token: expiredToken } });
    await prisma.recruiterInvitation.create({
      data: {
        email: authUser.email!,
        companyName: "Used Co",
        token: usedToken,
        expiresAt: new Date(Date.now() + 60_000),
        acceptedAt: new Date(),
      },
    });
    const used = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({ token: usedToken });
    expect(used.status).toBe(403);
    await prisma.recruiterInvitation.delete({ where: { token: usedToken } });
    await prisma.recruiterInvitation.create({
      data: {
        email: authUser.email!,
        companyName: "Acme",
        token: validToken,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const accepted = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({ token: validToken });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data).toMatchObject({
      role: "recruiter",
      onboardingComplete: true,
      recruiterProfile: { companyName: "Acme" },
    });
    const usedAgain = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({ token: validToken });
    expect(usedAgain.status).toBe(409);
  });

  it("syncs verified GitHub details, clears an unverified email, and audits deletion", async () => {
    const authUser = await newUser("webhook", `webhook-${suffix}@example.test`);
    await prisma.candidateProfile.create({ data: { userId: authUser.id } });
    const app = express();
    app.use(
      requestId,
      express.json({
        verify: (req, _res, buffer) => {
          (req as typeof req & { rawBody?: string }).rawBody =
            buffer.toString();
        },
      }),
    );
    app.use(
      "/api/v1/webhooks",
      createWebhooksRouter((payload) => JSON.parse(payload)),
    );
    app.use(errorHandler);
    process.env.CLERK_WEBHOOK_SECRET = "whsec_test";
    const updated = await request(app)
      .post("/api/v1/webhooks/clerk")
      .set("svix-id", `update-${suffix}`)
      .send({
        type: "user.updated",
        timestamp: Date.now(),
        data: {
          id: authUser.clerkUserId,
          first_name: "Webhook",
          last_name: "User",
          email_addresses: [
            {
              id: "email_primary",
              email_address: authUser.email,
              verification: { status: "unverified" },
            },
          ],
          primary_email_address_id: "email_primary",
          external_accounts: [
            {
              provider: "oauth_github",
              provider_user_id: "synthetic-github-id",
              username: "verified-octocat",
              verification: { status: "verified" },
            },
          ],
        },
      });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      success: true,
      data: { received: true },
    });
    expect(
      await prisma.user.findUnique({ where: { id: authUser.id } }),
    ).toMatchObject({
      email: null,
    });
    const github = await prisma.platformAccount.findFirst({
      where: {
        candidateProfile: { userId: authUser.id },
        platform: "github",
      },
    });
    expect(github).toMatchObject({
      handle: "verified-octocat",
      isVerified: true,
    });

    const ticket = await prisma.supportTicket.create({
      data: {
        ownerId: authUser.id,
        submissionKey: suffix,
        name: "Fixture",
        email: "test@example.test",
        category: "privacy",
        subject: "private",
        message: "private",
        replies: { create: { administrator: true, message: "private" } },
      },
    });
    const recipient = await newUser(
      "recipient",
      `recipient-${suffix}@example.test`,
    );
    const event = {
      userId: recipient.id,
      eventKey: "ticketOpened:" + ticket.reference,
    };
    await prisma.notification.create({
      data: {
        ...event,
        category: "support",
        title: "New request",
        message: "Request",
        destination: "/workspace/support?ticket=" + ticket.reference,
      },
    });
    const staged = {
      createdAt: new Date(),
      ...event,
      kind: "ticketOpened",
      reference: ticket.reference,
    };
    await prisma.notificationOutbox.create({ data: staged });
    await prisma.notificationRecovery.create({ data: staged });
    const deleted = await request(app)
      .post("/api/v1/webhooks/clerk")
      .set("svix-id", `delete-${suffix}`)
      .send({
        type: "user.deleted",
        timestamp: Date.now(),
        data: { id: authUser.clerkUserId },
      });
    expect(deleted.status).toBe(200);
    const replay = await request(app)
      .post("/api/v1/webhooks/clerk")
      .set("svix-id", `repeat-${suffix}`)
      .send({
        type: "user.deleted",
        timestamp: Date.now(),
        data: { id: authUser.clerkUserId },
      });
    expect(replay.status).toBe(200);
    expect(await prisma.notification.count({ where: event })).toBe(0);
    expect(await prisma.notificationOutbox.count({ where: event })).toBe(0);
    expect(await prisma.notificationRecovery.count({ where: event })).toBe(0);
    expect(
      await prisma.user.findUnique({ where: { id: authUser.id } }),
    ).toBeNull();
    expect(
      await prisma.supportTicket.findUnique({
        where: { reference: ticket.reference },
      }),
    ).toBeNull();
    expect(
      await prisma.supportReply.count({
        where: { reference: ticket.reference },
      }),
    ).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { entityId: authUser.id } }),
    ).toBe(0);
    expect(
      await prisma.auditLog.findFirst({
        where: {
          entityId: "removed",
          action: "auth.user_deleted",
          actorUserId: null,
        },
      }),
    ).not.toBeNull();
  });
});

it.each([429, 500, 503])(
  "denies access with retry guidance during provider failure %s",
  async (status) => {
    const app = appWithAuth(async () => {
      throw Object.assign(new Error("secret provider detail"), { status });
    });
    const response = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer synthetic");
    expect(response.status).toBe(503);
    expect(response.headers["retry-after"]).toBe("5");
    expect(response.body.error.requestId).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain(
      "secret provider detail",
    );
  },
);
