import "dotenv/config";
import { pool, prisma } from "../src/db";
import { DeveloperRole, PrismaClient } from "../src/generated/prisma/client";

interface RoleScoringRuleSeed {
  role: DeveloperRole;
  version: number;
  weights: Record<string, number>;
  thresholds: {
    ready: number;
    trainable: number;
    needsGrowth: number;
    highConfidenceTrust: number;
    mediumConfidenceTrust: number;
  };
  minEvidenceRules: {
    minPlatforms: number;
    requiredPlatforms: string[];
    requiredComponents: string[];
    minRepositories: number;
  };
}

export const ROLE_SCORING_RULE_SEEDS: RoleScoringRuleSeed[] = [
  {
    role: "sde",
    version: 1,
    weights: {
      codingProfile: 0.4,
      projectDepth: 0.25,
      testingAndDocker: 0.2,
      githubActivity: 0.15,
    },
    thresholds: {
      ready: 75,
      trainable: 50,
      needsGrowth: 0,
      highConfidenceTrust: 0.7,
      mediumConfidenceTrust: 0.4,
    },
    minEvidenceRules: {
      minPlatforms: 1,
      requiredPlatforms: ["github"],
      requiredComponents: ["codingProfile", "projectDepth"],
      minRepositories: 1,
    },
  },
  {
    role: "frontend",
    version: 1,
    weights: {
      frameworkRepos: 0.25,
      deployedProjects: 0.25,
      projectDepth: 0.2,
      githubActivity: 0.15,
      codingProfile: 0.15,
    },
    thresholds: {
      ready: 75,
      trainable: 50,
      needsGrowth: 0,
      highConfidenceTrust: 0.7,
      mediumConfidenceTrust: 0.4,
    },
    minEvidenceRules: {
      minPlatforms: 1,
      requiredPlatforms: ["github"],
      requiredComponents: ["frameworkRepos", "projectDepth"],
      minRepositories: 1,
    },
  },
  {
    role: "backend",
    version: 1,
    weights: {
      apiProjects: 0.25,
      projectDepth: 0.15,
      databaseEvidence: 0.15,
      testingAndDocker: 0.15,
      githubActivity: 0.15,
      codingProfile: 0.15,
    },
    thresholds: {
      ready: 75,
      trainable: 50,
      needsGrowth: 0,
      highConfidenceTrust: 0.7,
      mediumConfidenceTrust: 0.4,
    },
    minEvidenceRules: {
      minPlatforms: 1,
      requiredPlatforms: ["github"],
      requiredComponents: ["apiProjects", "projectDepth"],
      minRepositories: 1,
    },
  },
  {
    role: "full_stack",
    version: 1,
    weights: {
      frameworkRepos: 0.2,
      apiProjects: 0.2,
      deployedProjects: 0.15,
      projectDepth: 0.15,
      databaseEvidence: 0.1,
      testingAndDocker: 0.1,
      codingProfile: 0.1,
    },
    thresholds: {
      ready: 75,
      trainable: 50,
      needsGrowth: 0,
      highConfidenceTrust: 0.7,
      mediumConfidenceTrust: 0.4,
    },
    minEvidenceRules: {
      minPlatforms: 1,
      requiredPlatforms: ["github"],
      requiredComponents: ["frameworkRepos", "apiProjects", "projectDepth"],
      minRepositories: 2,
    },
  },
];

export async function seedScoringRules(client: PrismaClient): Promise<void> {
  for (const rule of ROLE_SCORING_RULE_SEEDS) {
    await client.roleScoringRule.upsert({
      where: { role: rule.role },
      update: {
        version: rule.version,
        weights: rule.weights,
        thresholds: rule.thresholds,
        minEvidenceRules: rule.minEvidenceRules,
        isActive: true,
      },
      create: {
        role: rule.role,
        version: rule.version,
        weights: rule.weights,
        thresholds: rule.thresholds,
        minEvidenceRules: rule.minEvidenceRules,
        isActive: true,
      },
    });
  }
}

export async function seedDatabase(client: PrismaClient): Promise<void> {
  await seedScoringRules(client);

  await client.user.upsert({
    where: { clerkUserId: "seed_admin_001" },
    update: {
      email: "admin@devrank.local",
      name: "DevRank Admin",
      role: "admin",
    },
    create: {
      clerkUserId: "seed_admin_001",
      email: "admin@devrank.local",
      name: "DevRank Admin",
      role: "admin",
    },
  });

  const recruiterUser = await client.user.upsert({
    where: { clerkUserId: "seed_recruiter_001" },
    update: {
      email: "recruiter@devrank.local",
      name: "Alex Rivera",
      role: "recruiter",
    },
    create: {
      clerkUserId: "seed_recruiter_001",
      email: "recruiter@devrank.local",
      name: "Alex Rivera",
      role: "recruiter",
    },
  });

  const recruiterProfile = await client.recruiterProfile.upsert({
    where: { userId: recruiterUser.id },
    update: {
      companyName: "Acme Engineering",
      title: "Senior Technical Recruiter",
    },
    create: {
      userId: recruiterUser.id,
      companyName: "Acme Engineering",
      title: "Senior Technical Recruiter",
    },
  });

  await client.jobPosting.upsert({
    where: { id: "seed_job_fullstack_001" },
    update: {
      recruiterProfileId: recruiterProfile.id,
      title: "Full Stack Software Engineer",
      description:
        "Build scalable web applications and APIs with TypeScript, React, Next.js, and PostgreSQL.",
      targetRole: "full_stack",
      experienceLevel: "mid",
      location: "Remote",
      isRemote: true,
      minScore: 70,
      requiredSkills: ["TypeScript", "React", "Node.js", "PostgreSQL"],
      status: "open",
    },
    create: {
      id: "seed_job_fullstack_001",
      recruiterProfileId: recruiterProfile.id,
      title: "Full Stack Software Engineer",
      description:
        "Build scalable web applications and APIs with TypeScript, React, Next.js, and PostgreSQL.",
      targetRole: "full_stack",
      experienceLevel: "mid",
      location: "Remote",
      isRemote: true,
      minScore: 70,
      requiredSkills: ["TypeScript", "React", "Node.js", "PostgreSQL"],
      status: "open",
    },
  });

  const candidateUser = await client.user.upsert({
    where: { clerkUserId: "seed_candidate_001" },
    update: {
      email: "candidate@devrank.local",
      name: "Samira Patel",
      role: "candidate",
    },
    create: {
      clerkUserId: "seed_candidate_001",
      email: "candidate@devrank.local",
      name: "Samira Patel",
      role: "candidate",
    },
  });

  await client.candidateProfile.upsert({
    where: { userId: candidateUser.id },
    update: {
      targetRole: "full_stack",
      bio: "Full stack developer building TypeScript web apps and distributed APIs.",
      location: "Bengaluru, India",
      experienceLevel: "mid",
      portfolioUrl: "https://samira.dev",
      deploymentUrls: ["https://demo.samira.dev"],
    },
    create: {
      userId: candidateUser.id,
      targetRole: "full_stack",
      bio: "Full stack developer building TypeScript web apps and distributed APIs.",
      location: "Bengaluru, India",
      experienceLevel: "mid",
      portfolioUrl: "https://samira.dev",
      deploymentUrls: ["https://demo.samira.dev"],
    },
  });
}

async function main(): Promise<void> {
  try {
    if (process.argv.includes("--rules-only")) {
      await seedScoringRules(prisma);
      console.log("Seeded DevRank scoring rules.");
    } else {
      await seedDatabase(prisma);
      console.log("Seeded DevRank database successfully.");
    }
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch(() => {
    console.error("Failed to seed DevRank database.");
    process.exit(1);
  });
}
