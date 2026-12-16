import { expect, it } from "vitest";
import { ROLE_SCORING_RULE_SEEDS_V1 } from "../../api/prisma/scoringRules";
import { roleWeights } from "./RoleWeights";

const componentByLabel: Record<string, string> = {
  "Coding Profile": "codingProfile",
  "Project Depth": "projectDepth",
  "Testing & Docker": "testingAndDocker",
  "GitHub Activity": "githubActivity",
  "Framework Repos": "frameworkRepos",
  "Deployed UI": "deployedProjects",
  "Deployed Projects": "deployedProjects",
  "API Projects": "apiProjects",
  "Database Evidence": "databaseEvidence",
};

it.each(ROLE_SCORING_RULE_SEEDS_V1)(
  "publishes the seeded default weights for $role",
  ({ role, weights }) => {
    expect(
      Object.fromEntries(
        roleWeights(role).map(({ label, weight }) => [
          componentByLabel[label],
          weight / 100,
        ]),
      ),
    ).toEqual(weights);
  },
);
