import { describe, expect, it } from "vitest";
import {
  AcceptRecruiterInvitationSchema,
  ApiErrorCodeSchema,
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
  CONSENT_POLICY_VERSION,
  CONSENT_PURPOSE_METADATA,
  CandidateConsentRecordSchema,
  CandidateConsentStateSchema,
  CandidateProfileSchema,
  CollectionMethodSchema,
  CollectionStatusSchema,
  ConsentPurposeSchema,
  CreateRecruiterInvitationSchema,
  CuidSchema,
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  EXPERIENCE_LEVEL_METADATA,
  ExperienceLevelSchema,
  HealthResponseSchema,
  HttpUrlSchema,
  IdSchema,
  IsoDateTimeSchema,
  LinkPlatformAccountSchema,
  ManualPlatformStatsSchema,
  NonEmptyStringSchema,
  PLATFORM_METADATA,
  PaginationMetaSchema,
  PaginationQuerySchema,
  PlatformAccountSchema,
  PlatformHandleSchema,
  PlatformSchema,
  PlatformVerificationChallengeSchema,
  ReadinessResponseSchema,
  RecruiterInvitationSchema,
  SelectUserRoleSchema,
  UpdateCandidateConsentSchema,
  UpdateCandidateProfileSchema,
  UserRoleSchema,
} from "../src";

const NOW_ISO = "2026-11-27T08:00:00.000Z";
const SAMPLE_CUID = "cjld2cjxh0000qzrmn831i7rn";

describe("common contracts", () => {
  it("validates primitives: NonEmptyString, Cuid, Id, IsoDateTime, and HttpUrl", () => {
    expect(NonEmptyStringSchema.parse("  hello world  ")).toBe("hello world");
    expect(NonEmptyStringSchema.safeParse("   ").success).toBe(false);

    expect(CuidSchema.safeParse(SAMPLE_CUID).success).toBe(true);
    expect(CuidSchema.safeParse("not-a-cuid").success).toBe(false);

    expect(IdSchema.safeParse(SAMPLE_CUID).success).toBe(true);
    expect(IdSchema.safeParse("seed_job_fullstack_001").success).toBe(true);
    expect(IdSchema.safeParse("bad/id").success).toBe(false);

    expect(IsoDateTimeSchema.safeParse(NOW_ISO).success).toBe(true);
    expect(
      IsoDateTimeSchema.safeParse("2026-11-27T13:30:00+05:30").success,
    ).toBe(true);
    expect(IsoDateTimeSchema.safeParse("2026-11-27").success).toBe(false);

    expect(HttpUrlSchema.parse("  https://samira.dev/portfolio  ")).toBe(
      "https://samira.dev/portfolio",
    );
    expect(HttpUrlSchema.safeParse("http://localhost:3000").success).toBe(true);
    expect(HttpUrlSchema.safeParse("ftp://example.com").success).toBe(false);
    expect(HttpUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(HttpUrlSchema.safeParse("data:text/plain,hello").success).toBe(
      false,
    );
    expect(HttpUrlSchema.safeParse("https:///missing-host").success).toBe(
      false,
    );
  });

  it("validates API success/error envelopes, error codes, pagination, and health", () => {
    expect(ApiErrorCodeSchema.options).toEqual([
      "VALIDATION_ERROR",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "CONSENT_REQUIRED",
      "RATE_LIMITED",
      "PAYLOAD_TOO_LARGE",
      "UNSUPPORTED_MEDIA_TYPE",
      "EXTERNAL_SERVICE_ERROR",
      "INTERNAL_ERROR",
    ]);

    const UserSummarySuccess = ApiSuccessResponseSchema(HealthResponseSchema);
    expect(
      UserSummarySuccess.parse({
        success: true,
        data: { status: "ok" },
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        requestId: "req_123",
      }),
    ).toEqual({
      success: true,
      data: { status: "ok" },
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      requestId: "req_123",
    });

    expect(
      ApiErrorResponseSchema.parse({
        success: false,
        error: {
          code: "CONSENT_REQUIRED",
          message: "Data collection consent is required",
          details: { purpose: "data_collection" },
          requestId: "req_456",
        },
      }),
    ).toBeTruthy();

    expect(
      ApiErrorResponseSchema.safeParse({
        success: false,
        error: { code: "UNKNOWN_CODE", message: "fail" },
      }).success,
    ).toBe(false);

    expect(PaginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(PaginationQuerySchema.parse({ page: "3", limit: "50" })).toEqual({
      page: 3,
      limit: 50,
    });
    expect(PaginationQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(PaginationQuerySchema.safeParse({ limit: 101 }).success).toBe(false);

    expect(
      PaginationMetaSchema.safeParse({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
      }).success,
    ).toBe(true);
    expect(ReadinessResponseSchema.safeParse({ status: "ready" }).success).toBe(
      true,
    );
  });
});

describe("roles and platform metadata contracts", () => {
  it("aligns all enums with Prisma definitions", () => {
    expect(UserRoleSchema.options).toEqual(["candidate", "recruiter", "admin"]);
    expect(DeveloperRoleSchema.options).toEqual([
      "sde",
      "frontend",
      "backend",
      "full_stack",
    ]);
    expect(ExperienceLevelSchema.options).toEqual([
      "student",
      "junior",
      "mid",
      "senior",
    ]);
    expect(PlatformSchema.options).toEqual([
      "github",
      "leetcode",
      "codeforces",
      "codewars",
      "atcoder",
      "gfg",
      "codechef",
    ]);
    expect(CollectionMethodSchema.options).toEqual([
      "auto_fetched",
      "manual_entry",
      "hybrid",
    ]);
    expect(CollectionStatusSchema.options).toEqual([
      "pending",
      "collecting",
      "scanning",
      "scoring",
      "generating_feedback",
      "done",
      "failed",
    ]);
  });

  it("provides complete metadata and profile URL builders for all roles, levels, and platforms", () => {
    for (const role of DeveloperRoleSchema.options) {
      expect(DEVELOPER_ROLE_METADATA[role].label.length).toBeGreaterThan(0);
      expect(
        DEVELOPER_ROLE_METADATA[role].primaryEvaluationFocus.length,
      ).toBeGreaterThan(0);
    }

    for (const level of ExperienceLevelSchema.options) {
      expect(EXPERIENCE_LEVEL_METADATA[level].label.length).toBeGreaterThan(0);
    }

    expect(PLATFORM_METADATA.github.defaultCollectionMethod).toBe(
      "auto_fetched",
    );
    expect(PLATFORM_METADATA.leetcode.defaultCollectionMethod).toBe(
      "auto_fetched",
    );
    expect(PLATFORM_METADATA.codeforces.defaultCollectionMethod).toBe(
      "auto_fetched",
    );
    expect(PLATFORM_METADATA.codewars.defaultCollectionMethod).toBe(
      "auto_fetched",
    );
    expect(PLATFORM_METADATA.atcoder.defaultCollectionMethod).toBe(
      "auto_fetched",
    );
    expect(PLATFORM_METADATA.gfg.defaultCollectionMethod).toBe("manual_entry");
    expect(PLATFORM_METADATA.codechef.defaultCollectionMethod).toBe(
      "manual_entry",
    );

    expect(PLATFORM_METADATA.github.supportsOwnershipVerification).toBe(true);
    expect(PLATFORM_METADATA.leetcode.supportsOwnershipVerification).toBe(true);
    expect(PLATFORM_METADATA.codeforces.supportsOwnershipVerification).toBe(
      true,
    );
    expect(PLATFORM_METADATA.gfg.supportsOwnershipVerification).toBe(false);

    expect(PLATFORM_METADATA.github.buildProfileUrl(" octocat ")).toBe(
      "https://github.com/octocat",
    );
    expect(PLATFORM_METADATA.leetcode.buildProfileUrl("samira_p")).toBe(
      "https://leetcode.com/u/samira_p",
    );
    expect(PLATFORM_METADATA.gfg.buildProfileUrl("samira")).toBe(
      "https://www.geeksforgeeks.org/user/samira/",
    );
  });
});

describe("auth contracts", () => {
  it("validates role selection, recruiter invitations, and /auth/me DTO", () => {
    expect(SelectUserRoleSchema.safeParse({ role: "candidate" }).success).toBe(
      true,
    );
    expect(
      SelectUserRoleSchema.safeParse({
        role: "recruiter",
        invitationToken: "inv_token_123",
      }).success,
    ).toBe(true);
    expect(SelectUserRoleSchema.safeParse({ role: "admin" }).success).toBe(
      false,
    );

    const invite = CreateRecruiterInvitationSchema.parse({
      email: "  Alex@Acme.com ",
      companyName: "Acme Engineering",
    });
    expect(invite).toEqual({
      email: "alex@acme.com",
      companyName: "Acme Engineering",
      expiresInDays: 7,
    });
    expect(
      CreateRecruiterInvitationSchema.safeParse({
        email: "invalid-email",
        companyName: "Acme",
      }).success,
    ).toBe(false);

    expect(
      AcceptRecruiterInvitationSchema.safeParse({
        token: "tok_abc123",
        title: "Staff Technical Recruiter",
      }).success,
    ).toBe(true);

    expect(
      RecruiterInvitationSchema.safeParse({
        id: SAMPLE_CUID,
        email: "alex@acme.com",
        invitedByUserId: null,
        companyName: "Acme Engineering",
        token: "tok_abc123",
        expiresAt: NOW_ISO,
        acceptedAt: null,
        createdAt: NOW_ISO,
      }).success,
    ).toBe(true);

    expect(
      AuthMeResponseSchema.safeParse({
        id: SAMPLE_CUID,
        clerkUserId: "user_2abc123",
        email: "samira@example.com",
        name: "Samira Patel",
        role: "candidate",
        onboardingComplete: true,
        candidateProfile: {
          id: SAMPLE_CUID,
          targetRole: "full_stack",
          experienceLevel: "mid",
          collectionStatus: "done",
        },
        recruiterProfile: null,
      }).success,
    ).toBe(true);
  });
});

describe("candidate and platform contracts", () => {
  it("validates candidate profile updates and deployment URL limits", () => {
    const validUpdate = UpdateCandidateProfileSchema.parse({
      targetRole: "full_stack",
      experienceLevel: "mid",
      bio: "  Full stack engineer  ",
      location: "Bengaluru, India",
      portfolioUrl: "https://samira.dev",
      deploymentUrls: [
        "https://app1.samira.dev",
        "https://app2.samira.dev",
        "https://app3.samira.dev",
        "https://app4.samira.dev",
        "https://app5.samira.dev",
      ],
    });
    expect(validUpdate.bio).toBe("Full stack engineer");

    expect(
      UpdateCandidateProfileSchema.safeParse({
        deploymentUrls: [
          "https://1.example.com",
          "https://2.example.com",
          "https://3.example.com",
          "https://4.example.com",
          "https://5.example.com",
          "https://6.example.com",
        ],
      }).success,
    ).toBe(false);

    expect(
      UpdateCandidateProfileSchema.safeParse({
        portfolioUrl: "ftp://samira.dev",
      }).success,
    ).toBe(false);

    expect(
      CandidateProfileSchema.safeParse({
        id: SAMPLE_CUID,
        userId: SAMPLE_CUID,
        targetRole: "backend",
        bio: null,
        location: null,
        deploymentUrls: ["https://api.example.com"],
        experienceLevel: "junior",
        portfolioUrl: null,
        collectionStatus: "pending",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);
  });

  it("validates platform handles, linking payloads, manual stats, and verification challenges", () => {
    expect(PlatformHandleSchema.parse("  samira-dev_01  ")).toBe(
      "samira-dev_01",
    );
    expect(PlatformHandleSchema.safeParse("https://github.com/a").success).toBe(
      false,
    );
    expect(PlatformHandleSchema.safeParse("user name").success).toBe(false);
    expect(PlatformHandleSchema.safeParse("..").success).toBe(false);

    expect(
      ManualPlatformStatsSchema.safeParse({
        problemsSolved: 250,
        easySolved: 100,
        mediumSolved: 120,
        hardSolved: 30,
        contestRating: 1825.5,
        maxRating: 1910,
        globalRank: 4200,
        contestsParticipated: 24,
        streakDays: 45,
        codingScore: 950,
      }).success,
    ).toBe(true);

    expect(
      ManualPlatformStatsSchema.safeParse({ problemsSolved: -1 }).success,
    ).toBe(false);
    expect(
      ManualPlatformStatsSchema.safeParse({ problemsSolved: 12.5 }).success,
    ).toBe(false);

    expect(
      LinkPlatformAccountSchema.safeParse({
        platform: "gfg",
        handle: "samira_gfg",
        profileUrl: "https://www.geeksforgeeks.org/user/samira_gfg/",
        manualStats: { problemsSolved: 180, codingScore: 640 },
      }).success,
    ).toBe(true);

    expect(
      PlatformVerificationChallengeSchema.safeParse({
        platform: "github",
        handle: "samirap",
        verificationToken: "devrank-verify-9f8e7d",
        expiresAt: NOW_ISO,
        instructions: "Add the verification token to your GitHub bio.",
      }).success,
    ).toBe(true);

    expect(
      PlatformAccountSchema.safeParse({
        id: SAMPLE_CUID,
        candidateProfileId: SAMPLE_CUID,
        platform: "github",
        collectionMethod: "auto_fetched",
        handle: "samirap",
        profileUrl: "https://github.com/samirap",
        isVerified: true,
        verificationToken: null,
        verificationExpiresAt: null,
        verifiedAt: NOW_ISO,
        manualStats: null,
        lastSyncedAt: NOW_ISO,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);
  });
});

describe("consent contracts", () => {
  it("validates independent consent purposes, updates, and consent state DTOs", () => {
    expect(ConsentPurposeSchema.options).toEqual([
      "data_collection",
      "recruiter_discovery",
      "recruiter_outreach",
      "contact_sharing",
      "scorecard_sharing",
      "resume_sharing",
    ]);

    for (const purpose of ConsentPurposeSchema.options) {
      expect(CONSENT_PURPOSE_METADATA[purpose].label.length).toBeGreaterThan(0);
    }
    expect(CONSENT_PURPOSE_METADATA.data_collection.requiredForEvaluation).toBe(
      true,
    );
    expect(
      CONSENT_PURPOSE_METADATA.recruiter_discovery.requiredForEvaluation,
    ).toBe(false);

    expect(
      UpdateCandidateConsentSchema.safeParse({
        consents: [
          { purpose: "data_collection", granted: true },
          { purpose: "recruiter_discovery", granted: false },
        ],
      }).success,
    ).toBe(true);

    expect(
      UpdateCandidateConsentSchema.safeParse({
        consents: [],
      }).success,
    ).toBe(false);

    expect(
      UpdateCandidateConsentSchema.safeParse({
        consents: [
          { purpose: "data_collection", granted: true },
          { purpose: "data_collection", granted: false },
        ],
      }).success,
    ).toBe(false);

    expect(
      CandidateConsentRecordSchema.safeParse({
        id: SAMPLE_CUID,
        candidateProfileId: SAMPLE_CUID,
        purpose: "data_collection",
        granted: true,
        policyVersion: CONSENT_POLICY_VERSION,
        grantedAt: NOW_ISO,
        withdrawnAt: null,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);

    expect(
      CandidateConsentStateSchema.safeParse({
        candidateProfileId: SAMPLE_CUID,
        policyVersion: CONSENT_POLICY_VERSION,
        permissions: {
          data_collection: true,
          recruiter_discovery: true,
          recruiter_outreach: false,
          contact_sharing: false,
          scorecard_sharing: false,
          resume_sharing: false,
        },
        records: [
          {
            id: SAMPLE_CUID,
            candidateProfileId: SAMPLE_CUID,
            purpose: "data_collection",
            granted: true,
            policyVersion: CONSENT_POLICY_VERSION,
            grantedAt: NOW_ISO,
            withdrawnAt: null,
            createdAt: NOW_ISO,
            updatedAt: NOW_ISO,
          },
        ],
      }).success,
    ).toBe(true);
  });
});
