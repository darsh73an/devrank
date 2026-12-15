import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { afterAll, expect, it } from "vitest";
import { pool } from "../src/db";

const dayTwo = "20261215000000_professional_candidate_profile";
const migrations = new URL("../prisma/migrations/", import.meta.url);

afterAll(async () => pool.end());

it("adds professional profiles to pre-existing accounts without rewriting their data or granting consent", async () => {
  const schema = `profile_migration_${randomUUID().replaceAll("-", "")}`;
  const client = await pool.connect();
  const sql = async (migration: string) =>
    (await readFile(new URL(`${migration}/migration.sql`, migrations), "utf8"))
      // The test wraps the full migration history in one transaction.
      .replace(/^BEGIN;\s*|\s*COMMIT;\s*$/g, "");
  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query("SELECT set_config('search_path', $1, true)", [schema]);
    const history = (await readdir(migrations)).sort();
    for (const migration of history.filter(
      (name) => /^\d/.test(name) && name < dayTwo,
    )) {
      await client.query(await sql(migration));
    }
    await client.query(`
      INSERT INTO "User" ("id", "clerkUserId", "email", "name", "updatedAt")
      VALUES ('owner', 'clerk_existing', 'private@example.test', 'Existing Candidate', now());
      INSERT INTO "CandidateProfile" ("id", "userId", "targetRole", "onboardingStep", "bio", "location",
        "portfolioUrl", "deploymentUrls", "updatedAt")
      VALUES ('profile', 'owner', 'backend', 'evaluation', 'Existing bio', 'Existing city',
        'https://portfolio.example.test', ARRAY['https://deployment.example.test'], now());
      INSERT INTO "CandidateConsent" ("id", "candidateProfileId", "purpose", "granted", "policyVersion", "updatedAt")
      VALUES ('consent', 'profile', 'recruiter_discovery', true, '1', now());
      INSERT INTO "PlatformAccount" ("id", "candidateProfileId", "platform", "handle", "isVerified", "updatedAt")
      VALUES ('github', 'profile', 'github', 'existing-candidate', true, now());
    `);
    const snapshot = () =>
      client.query(`
      SELECT "User".*, "CandidateProfile"."bio", "CandidateProfile"."location", "CandidateProfile"."portfolioUrl",
        "CandidateProfile"."deploymentUrls", "CandidateProfile"."targetRole", "CandidateProfile"."onboardingStep",
        row_to_json("PlatformAccount") AS github, row_to_json("CandidateConsent") AS consent
      FROM "User" JOIN "CandidateProfile" ON "userId" = "User".id
      JOIN "CandidateConsent" ON "CandidateConsent"."candidateProfileId" = "CandidateProfile".id
      JOIN "PlatformAccount" ON "PlatformAccount"."candidateProfileId" = "CandidateProfile".id
    `);
    const before = (await snapshot()).rows;
    expect(before).toHaveLength(1);

    await client.query(await sql(dayTwo));
    expect((await snapshot()).rows).toEqual(before);
    expect(
      (
        await client.query(
          `SELECT "publicProfileId", "publicProfileConsentAt", "openToWork" FROM "CandidateProfile"`,
        )
      ).rows,
    ).toEqual([
      {
        publicProfileId: null,
        publicProfileConsentAt: null,
        openToWork: false,
      },
    ]);
    await expect(
      client.query(
        `UPDATE "CandidateProfile" SET "publicProfileId" = gen_random_uuid()`,
      ),
    ).rejects.toMatchObject({
      code: "23514",
      constraint: "CandidateProfile_public_profile_consent_check",
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
