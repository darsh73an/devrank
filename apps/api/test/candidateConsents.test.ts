import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  CandidateConsentStateSchema,
  CONSENT_POLICY_VERSION,
  type UpdateCandidateConsent,
} from "@devrank/contracts";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createCandidateRouter } from "../src/routes/candidate";
import { withCandidateDataCollectionConsent } from "../src/services/candidateConsents";
import { findDiscoverableCandidateIds } from "../src/services/recruiterDiscovery";

const prefix = `consents-${randomUUID()}`;
const clerkId = (label: string) => `${prefix}-${label}`;
const email = (label: string) => `${clerkId(label)}@example.test`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: clerkId(label),
    email: email(label),
    name: null,
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/api/v1/candidate", createCandidateRouter(auth));
app.use(errorHandler);

const path = "/api/v1/candidate/consents";
const responseSchema = ApiSuccessResponseSchema(CandidateConsentStateSchema);
const bearer = (label: string) => `Bearer ${label}`;
const get = (label: string) =>
  request(app).get(path).set("Authorization", bearer(label));
const put = (label: string, consents: UpdateCandidateConsent["consents"]) =>
  request(app)
    .put(path)
    .set("Authorization", bearer(label))
    .send({
      consents: consents.map((item) => ({
        policyVersion: CONSENT_POLICY_VERSION,
        ...item,
      })),
    });
const disabled = {
  data_collection: false,
  recruiter_discovery: false,
  recruiter_outreach: false,
  contact_sharing: false,
  scorecard_sharing: false,
  resume_sharing: false,
};

function state(response: request.Response) {
  expect(response.status).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  const parsed = responseSchema.parse(response.body);
  expect(parsed).toEqual(response.body);
  expect(parsed.requestId).toBe(response.headers["x-request-id"]);
  return parsed.data;
}

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const { error } = ApiErrorResponseSchema.parse(response.body);
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers["x-request-id"]);
}

function candidate(label: string) {
  return prisma.candidateProfile.findFirstOrThrow({
    where: { user: { clerkUserId: clerkId(label) } },
    select: { id: true, userId: true },
  });
}

describe("candidate consent routes", () => {
  beforeAll(async () => {
    await Promise.all(
      [
        "default",
        "update",
        "discovery",
        "other",
        "legacy",
        "processing",
        "concurrent",
        "invalid",
        "admin",
        "recruiter",
      ].map((label) =>
        prisma.user.create({
          data: {
            clerkUserId: clerkId(label),
            email: email(label),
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

  it("requires the displayed policy for grants only", async () => {
    for (const policyVersion of [undefined, "old", "future"]) {
      await put("default", [
        { purpose: "data_collection", granted: true, policyVersion },
      ]).expect(409);
      await put("processing", [
        { purpose: "data_collection", granted: false, policyVersion },
      ]).expect(200);
    }
  });
  it("returns four denied defaults with the active policy and no synthetic records", async () => {
    const profile = await candidate("default");
    expect(state(await get("default"))).toEqual({
      candidateProfileId: profile.id,
      policyVersion: CONSENT_POLICY_VERSION,
      permissions: disabled,
      records: [],
    });
    expect(
      await prisma.candidateConsent.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(0);
  });

  it("tracks independent permissions and audits real transitions, including re-grants", async () => {
    const profile = await candidate("update");
    const grant = state(
      await put("update", [
        { purpose: "data_collection", granted: true },
        {
          purpose: "recruiter_outreach",
          granted: true,
          policyVersion: CONSENT_POLICY_VERSION,
        },
        { purpose: "contact_sharing", granted: false },
      ]),
    );
    expect(grant.permissions).toEqual({
      ...disabled,
      data_collection: true,
      recruiter_outreach: true,
    });
    const dataRecord = grant.records.find(
      ({ purpose }) => purpose === "data_collection",
    )!;
    expect(dataRecord).toMatchObject({
      policyVersion: CONSENT_POLICY_VERSION,
      grantedAt: expect.any(String),
      withdrawnAt: null,
    });
    expect(
      grant.records.find(({ purpose }) => purpose === "recruiter_outreach"),
    ).toMatchObject({ policyVersion: CONSENT_POLICY_VERSION });
    expect(
      grant.records.find(({ purpose }) => purpose === "contact_sharing"),
    ).toMatchObject({ grantedAt: null, withdrawnAt: null });

    const revoked = state(
      await put("update", [{ purpose: "data_collection", granted: false }]),
    );
    expect(revoked.permissions).toEqual({
      ...disabled,
      recruiter_outreach: true,
    });
    const revokedRecord = revoked.records.find(
      ({ purpose }) => purpose === "data_collection",
    )!;
    expect(revokedRecord).toMatchObject({
      id: dataRecord.id,
      grantedAt: dataRecord.grantedAt,
      withdrawnAt: expect.any(String),
    });
    expect(
      state(
        await put("update", [{ purpose: "data_collection", granted: false }]),
      ),
    ).toEqual(revoked);
    expect(state(await get("update"))).toEqual(revoked);

    const regrant = state(
      await put("update", [{ purpose: "data_collection", granted: true }]),
    );
    expect(
      regrant.records.find(({ purpose }) => purpose === "data_collection"),
    ).toMatchObject({
      id: dataRecord.id,
      granted: true,
      withdrawnAt: null,
    });
    const history = await prisma.auditLog.findMany({
      where: {
        actorUserId: profile.userId,
        entityId: dataRecord.id,
        action: "candidate.consent_updated",
      },
    });
    expect(history).toHaveLength(3);
    expect(history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          metadata: expect.objectContaining({
            granted: true,
            previousGranted: null,
          }),
        }),
        expect.objectContaining({
          metadata: expect.objectContaining({
            candidateProfileId: profile.id,
            purpose: "data_collection",
            granted: false,
            previousGranted: true,
            withdrawnAt: revokedRecord.withdrawnAt,
            policyVersion: CONSENT_POLICY_VERSION,
          }),
        }),
        expect.objectContaining({
          metadata: expect.objectContaining({
            granted: true,
            previousGranted: false,
          }),
        }),
      ]),
    );
  });

  it("immediately excludes a revoked profile from fresh and previously selected discovery results", async () => {
    const first = await candidate("discovery");
    const other = await candidate("other");
    const scope = [first.id, other.id];
    expect(await findDiscoverableCandidateIds(scope)).toEqual([]);
    await put("discovery", [
      { purpose: "data_collection", granted: true },
      { purpose: "recruiter_discovery", granted: true },
      { purpose: "contact_sharing", granted: true },
    ]).expect(200);
    await put("other", [
      { purpose: "recruiter_discovery", granted: true },
    ]).expect(200);
    const previouslySelected = await findDiscoverableCandidateIds(scope);
    expect(previouslySelected).toEqual([...scope].sort());

    const revoked = state(
      await put("discovery", [
        { purpose: "recruiter_discovery", granted: false },
      ]),
    );
    expect(revoked.permissions).toEqual({
      ...disabled,
      data_collection: true,
      contact_sharing: true,
    });
    expect(await findDiscoverableCandidateIds(previouslySelected)).toEqual([
      other.id,
    ]);
    expect(await findDiscoverableCandidateIds()).not.toContain(first.id);
    expect(await findDiscoverableCandidateIds()).toContain(other.id);
    expect(await findDiscoverableCandidateIds([])).toEqual([]);
    expect(state(await get("other")).permissions).toEqual({
      ...disabled,
      recruiter_discovery: true,
    });
  });

  it("uses the newest record for both the consent response and recruiter discovery", async () => {
    const profile = await candidate("legacy");
    for (const [time, granted] of [
      [100, true],
      [200, false],
    ] as const) {
      await prisma.candidateConsent.create({
        data: {
          candidateProfileId: profile.id,
          purpose: "recruiter_discovery",
          granted,
          createdAt: new Date(time),
          updatedAt: new Date(time),
          policyVersion: CONSENT_POLICY_VERSION,
        },
      });
    }
    const before = state(await get("legacy"));
    expect(before.permissions.recruiter_discovery).toBe(false);
    expect(before.records).toHaveLength(1);
    expect(await findDiscoverableCandidateIds([profile.id])).toEqual([]);
    const updated = state(
      await put("legacy", [{ purpose: "recruiter_discovery", granted: true }]),
    );
    expect(updated.records).toHaveLength(1);
    expect(updated.records[0].id).toBe(before.records[0].id);
    expect(await findDiscoverableCandidateIds([profile.id])).toEqual([
      profile.id,
    ]);
  });

  it("blocks new assessment collection after withdrawal and retains existing snapshots", async () => {
    const profile = await candidate("processing");
    const createRun = () =>
      withCandidateDataCollectionConsent(
        profile.userId,
        (tx, candidateProfileId) =>
          tx.collectionRun.create({ data: { candidateProfileId } }),
      );

    await expect(createRun()).rejects.toMatchObject({
      status: 403,
      code: "CONSENT_REQUIRED",
    });
    await put("processing", [
      { purpose: "data_collection", granted: true },
      { purpose: "recruiter_discovery", granted: true },
    ]).expect(200);
    const run = await createRun();
    const snapshot = await prisma.platformSnapshot.create({
      data: {
        candidateProfileId: profile.id,
        collectionRunId: run.id,
        platform: "github",
        collectionMethod: "auto_fetched",
        rawPayload: {},
        normalizedMetrics: {},
        trustWeight: 1,
      },
    });
    await put("processing", [
      { purpose: "data_collection", granted: false },
    ]).expect(200);
    expect(
      (await prisma.collectionRun.findUniqueOrThrow({ where: { id: run.id } }))
        .status,
    ).toBe("failed");
    await expect(createRun()).rejects.toMatchObject({
      status: 403,
      code: "CONSENT_REQUIRED",
    });
    expect(
      await prisma.collectionRun.count({
        where: { candidateProfileId: profile.id },
      }),
    ).toBe(1);
    expect(
      await prisma.platformSnapshot.findUnique({ where: { id: snapshot.id } }),
    ).toEqual(snapshot);
    expect(await findDiscoverableCandidateIds([profile.id])).toEqual([
      profile.id,
    ]);
  });

  it("serializes concurrent writes for one candidate and preserves both changes", async () => {
    const results = await Promise.all([
      put("concurrent", [{ purpose: "recruiter_outreach", granted: true }]),
      put("concurrent", [{ purpose: "contact_sharing", granted: true }]),
    ]);
    for (const result of results) expect(result.status).toBe(200);
    const saved = state(await get("concurrent"));
    expect(saved.records).toHaveLength(2);
    expect(saved.permissions).toEqual({
      ...disabled,
      recruiter_outreach: true,
      contact_sharing: true,
    });
  });

  it.each([
    {},
    { consents: [] },
    { consents: [{ purpose: "github", granted: true }] },
    { consents: [{ purpose: "data_collection", granted: "true" }] },
    {
      consents: [
        { purpose: "contact_sharing", granted: true, policyVersion: " " },
      ],
    },
    {
      consents: [
        { purpose: "recruiter_discovery", granted: true },
        { purpose: "recruiter_discovery", granted: false },
      ],
    },
  ])("rejects invalid updates %j without recording a change", async (body) => {
    const response = await request(app)
      .put(path)
      .set("Authorization", bearer("invalid"))
      .send(body);
    expectError(response, 400, "VALIDATION_ERROR");
    expect(state(await get("invalid")).permissions).toEqual(disabled);
    const profile = await candidate("invalid");
    expect(
      await prisma.auditLog.count({ where: { actorUserId: profile.userId } }),
    ).toBe(0);
  });

  it.each(["admin", "recruiter", "incomplete"])(
    "denies access to %s",
    async (label) => {
      expectError(await get(label), 403, "FORBIDDEN");
      expectError(
        await put(label, [{ purpose: "data_collection", granted: true }]),
        403,
        "FORBIDDEN",
      );
    },
  );

  it("requires authentication on both endpoints", async () => {
    expectError(await request(app).get(path), 401, "UNAUTHORIZED");
    expectError(await request(app).put(path).send({}), 401, "UNAUTHORIZED");
  });
});
