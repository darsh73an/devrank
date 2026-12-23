import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, expect, it, vi } from "vitest";
import { pool, prisma } from "../src/db";
import { requireAuth } from "../src/middleware/auth";

const subject = "lab-" + randomUUID();
const getUser = vi.fn();
vi.mock("@clerk/backend", () => ({
  verifyToken: async () => ({ sub: subject, sid: "session" }),
  createClerkClient: () => ({ users: { getUser } }),
}));

const app = express().get("/", requireAuth, (req, res) => {
  res.json(req.authUser!.gitlab ?? null);
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { clerkUserId: subject } });
  await prisma.$disconnect();
  await pool.end();
});

it.each([
  ["oauth_gitlab", "verified", "12345", true],
  ["gitlab", "verified", "12345", true],
  ["oauth_gitlab", "unverified", "12345", false],
  ["oauth_gitlab", "verified", "0", false],
  ["oauth_gitlab", "verified", "012345", false],
  ["oauth_gitlab", "verified", "external_12345", false],
] as const)(
  "maps Clerk %s %s provider ID %s",
  async (provider, status, providerUserId, valid) => {
    getUser.mockResolvedValueOnce({
      emailAddresses: [],
      updatedAt: Date.now(),
      externalAccounts: [
        {
          id: "external_789",
          provider,
          verification: { status },
          username: "LabUser",
          providerUserId,
        },
      ],
    });
    const response = await request(app)
      .get("/")
      .set("Authorization", "Bearer fixture")
      .expect(200);
    expect(response.body).toEqual(
      valid
        ? {
            handle: "LabUser",
            providerId: "12345",
            externalAccountId: "external_789",
          }
        : null,
    );
  },
);
