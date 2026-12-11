import type { DeveloperRole } from "../src/generated/prisma/client";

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

export const ROLE_SCORING_RULE_SEEDS_V1: RoleScoringRuleSeed[] = [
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
