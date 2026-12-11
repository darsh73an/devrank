import { readFile } from "node:fs/promises";
import { RoleScoringRuleSchema } from "@devrank/contracts";
import { ROLE_SCORING_RULE_SEEDS_V1 } from "../../api/prisma/scoringRules";
import { buildValidationReport } from "../src/validation/report";
import { parseReviewedDataset } from "../src/validation/reviewed";
import { createSyntheticBenchmark } from "../src/validation/synthetic";

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--reviewed")) {
    console.error(
      "Usage: npm run --silent validate:scoring [-- --reviewed /private/dataset.json]",
    );
    process.exitCode = 1;
    return;
  }

  const date = "2026-12-01T12:00:00.000Z";
  const dataset = args.length
    ? parseReviewedDataset(JSON.parse(await readFile(args[1], "utf8")))
    : {
        ...(await createSyntheticBenchmark()),
        rules: ROLE_SCORING_RULE_SEEDS_V1.map((rule) =>
          RoleScoringRuleSchema.parse({
            ...rule,
            id: `seed-rule-${rule.role}-v1`,
            isActive: true,
            createdAt: date,
            updatedAt: date,
          }),
        ),
      };

  process.stdout.write(
    JSON.stringify(buildValidationReport(dataset), null, 2) + "\n",
  );
}

void main().catch(() => {
  // Exclude file paths and input values from failures for private reviewed datasets.
  console.error(
    "Score validation failed. Check the dataset schema, case scope, consent attestations and role rules.",
  );
  process.exitCode = 1;
});
