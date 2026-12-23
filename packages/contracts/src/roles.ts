import { platformCapabilities } from "./platformCapabilities";
import { z } from "zod";

/**
 * Platform user roles aligned with Prisma `UserRole`.
 */
export const UserRoleSchema = z.enum(["candidate", "recruiter", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

/**
 * Supported candidate evaluation roles aligned with Prisma `DeveloperRole`.
 */
export const DeveloperRoleSchema = z.enum([
  "sde",
  "frontend",
  "backend",
  "full_stack",
]);
export type DeveloperRole = z.infer<typeof DeveloperRoleSchema>;

export interface DeveloperRoleMetadata {
  role: DeveloperRole;
  label: string;
  shortLabel: string;
  description: string;
  primaryEvaluationFocus: string;
}

export const DEVELOPER_ROLE_METADATA: Record<
  DeveloperRole,
  DeveloperRoleMetadata
> = {
  sde: {
    role: "sde",
    label: "Software Development Engineer",
    shortLabel: "SDE",
    description:
      "Evaluates algorithmic problem solving, core engineering projects, testing, containerization, and consistent GitHub activity.",
    primaryEvaluationFocus:
      "Coding Profile (40%), Project Depth (25%), Testing & Docker (20%), GitHub Activity (15%)",
  },
  frontend: {
    role: "frontend",
    label: "Frontend Developer",
    shortLabel: "Frontend",
    description:
      "Evaluates UI framework repositories, live deployed web applications, project architecture, GitHub activity, and coding fundamentals.",
    primaryEvaluationFocus:
      "Framework Repos (25%), Deployed UI (25%), Project Depth (20%), GitHub Activity (15%), Coding Profile (15%)",
  },
  backend: {
    role: "backend",
    label: "Backend Developer",
    shortLabel: "Backend",
    description:
      "Evaluates API service design, database schemas and migrations, testing and Docker setup, project depth, and coding fundamentals.",
    primaryEvaluationFocus:
      "API Projects (25%), Project Depth (15%), Database Evidence (15%), Testing & Docker (15%), GitHub Activity (15%), Coding Profile (15%)",
  },
  full_stack: {
    role: "full_stack",
    label: "Full Stack Developer",
    shortLabel: "Full Stack",
    description:
      "Evaluates end-to-end delivery across frontend frameworks, backend APIs, live deployments, databases, testing, and coding profiles.",
    primaryEvaluationFocus:
      "Framework Repos (20%), API Projects (20%), Deployed Projects (15%), Project Depth (15%), Database Evidence (10%), Testing & Docker (10%), Coding Profile (10%)",
  },
};

/**
 * Candidate experience levels aligned with Prisma `ExperienceLevel`.
 */
export const ExperienceLevelSchema = z.enum([
  "student",
  "junior",
  "mid",
  "senior",
]);
export type ExperienceLevel = z.infer<typeof ExperienceLevelSchema>;

export interface ExperienceLevelMetadata {
  level: ExperienceLevel;
  label: string;
  description: string;
}

export const EXPERIENCE_LEVEL_METADATA: Record<
  ExperienceLevel,
  ExperienceLevelMetadata
> = {
  student: {
    level: "student",
    label: "Student / Intern",
    description:
      "Currently studying or seeking internships and entry-level engineering roles.",
  },
  junior: {
    level: "junior",
    label: "Junior (0–2 years)",
    description:
      "Early-career engineer building production software and foundational architecture skills.",
  },
  mid: {
    level: "mid",
    label: "Mid-Level (2–5 years)",
    description:
      "Independent engineer delivering end-to-end features, APIs, and tested systems.",
  },
  senior: {
    level: "senior",
    label: "Senior (5+ years)",
    description:
      "Experienced engineer driving system architecture, reliability, and technical mentorship.",
  },
};

/**
 * Data collection provenance methods aligned with Prisma `CollectionMethod`.
 */
export const CollectionMethodSchema = z.enum([
  "auto_fetched",
  "manual_entry",
  "hybrid",
]);
export type CollectionMethod = z.infer<typeof CollectionMethodSchema>;

/**
 * Supported developer platforms aligned with Prisma `Platform`.
 */
export const PlatformSchema = z.enum([
  "github",
  "leetcode",
  "codeforces",
  "codewars",
  "atcoder",
  "gfg",
  "codechef",
  "gitlab",
  "hackerrank",
]);
export type Platform = z.infer<typeof PlatformSchema>;

export interface PlatformMetadata {
  platform: Platform;
  displayName: string;
  defaultCollectionMethod: Exclude<CollectionMethod, "hybrid">;
  /** Whether the platform supports a direct ownership challenge. */
  supportsOwnershipVerification: boolean;
  buildProfileUrl: (handle: string) => string;
}

function encodeHandle(handle: string): string {
  return encodeURIComponent(handle.trim());
}

const defaultCapabilities = platformCapabilities();
function defaultPlatformSupport(platform: Platform) {
  const { ownership, automaticMetrics } = defaultCapabilities[platform];
  return {
    defaultCollectionMethod:
      automaticMetrics === "unavailable"
        ? ("manual_entry" as const)
        : ("auto_fetched" as const),
    supportsOwnershipVerification: ownership !== "unavailable",
  };
}

export const PLATFORM_METADATA: Record<Platform, PlatformMetadata> = {
  gitlab: {
    platform: "gitlab",
    displayName: "GitLab",
    ...defaultPlatformSupport("gitlab"),
    buildProfileUrl: (handle) => `https://gitlab.com/${encodeHandle(handle)}`,
  },
  hackerrank: {
    platform: "hackerrank",
    displayName: "HackerRank",
    ...defaultPlatformSupport("hackerrank"),
    buildProfileUrl: (handle) =>
      `https://www.hackerrank.com/profile/${encodeHandle(handle)}`,
  },
  github: {
    platform: "github",
    displayName: "GitHub",
    ...defaultPlatformSupport("github"),
    buildProfileUrl: (handle) => `https://github.com/${encodeHandle(handle)}`,
  },
  leetcode: {
    platform: "leetcode",
    displayName: "LeetCode",
    ...defaultPlatformSupport("leetcode"),
    buildProfileUrl: (handle) =>
      `https://leetcode.com/u/${encodeHandle(handle)}`,
  },
  codeforces: {
    platform: "codeforces",
    displayName: "Codeforces",
    ...defaultPlatformSupport("codeforces"),
    buildProfileUrl: (handle) =>
      `https://codeforces.com/profile/${encodeHandle(handle)}`,
  },
  codewars: {
    platform: "codewars",
    displayName: "Codewars",
    ...defaultPlatformSupport("codewars"),
    buildProfileUrl: (handle) =>
      `https://www.codewars.com/users/${encodeHandle(handle)}`,
  },
  atcoder: {
    platform: "atcoder",
    displayName: "AtCoder",
    ...defaultPlatformSupport("atcoder"),
    buildProfileUrl: (handle) =>
      `https://atcoder.jp/users/${encodeHandle(handle)}`,
  },
  gfg: {
    platform: "gfg",
    displayName: "GeeksforGeeks",
    ...defaultPlatformSupport("gfg"),
    buildProfileUrl: (handle) =>
      `https://www.geeksforgeeks.org/user/${encodeHandle(handle)}/`,
  },
  codechef: {
    platform: "codechef",
    displayName: "CodeChef",
    ...defaultPlatformSupport("codechef"),
    buildProfileUrl: (handle) =>
      `https://www.codechef.com/users/${encodeHandle(handle)}`,
  },
};

/**
 * Pipeline collection statuses aligned with Prisma `CollectionStatus`.
 */
export const CollectionStatusSchema = z.enum([
  "pending",
  "collecting",
  "scanning",
  "scoring",
  "generating_feedback",
  "done",
  "failed",
]);
export type CollectionStatus = z.infer<typeof CollectionStatusSchema>;
