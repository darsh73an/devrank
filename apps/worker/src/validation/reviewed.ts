import {
  DeveloperRoleSchema,
  DeploymentVerificationSchema,
  IdSchema,
  IsoDateTimeSchema,
  ManualPlatformStatsSchema,
  PlatformAccountSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
  RoleScoringRuleSchema,
} from "@devrank/contracts";
import { z } from "zod";
import { referenceReadiness } from "./metrics";

const accountSchema = PlatformAccountSchema.pick({
  id: true,
  candidateProfileId: true,
  platform: true,
  handle: true,
  isVerified: true,
})
  .partial({ id: true })
  .extend({ manualStats: ManualPlatformStatsSchema.nullable() })
  .strict();

const evidenceSchema = z.strictObject({
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  platformAccounts: accountSchema.array().optional(),
  platformSnapshots: PlatformSnapshotSummarySchema.strict().array().optional(),
  repositories: RepositoryEvidenceSchema.strict().array().optional(),
  deploymentUrls: DeploymentVerificationSchema.shape.url.array().optional(),
  deployments: DeploymentVerificationSchema.strict().array().optional(),
});

const referenceSchema = z
  .strictObject({
    caseId: IdSchema,
    score: z.number().min(0).max(100).optional(),
    readiness: z.enum(referenceReadiness).optional(),
    reviewerIds: IdSchema.array().min(2),
    reviewedAt: IsoDateTimeSchema,
  })
  .refine(
    (row) =>
      (row.score !== undefined || row.readiness !== undefined) &&
      new Set(row.reviewerIds).size === row.reviewerIds.length,
    "A reference requires at least one label and distinct blinded reviewers",
  );

const reviewedDatasetSchema = z.strictObject({
  schemaVersion: z.literal(1),
  kind: z.literal("human_reviewed"),
  datasetId: IdSchema,
  rubricVersion: IdSchema,
  rules: RoleScoringRuleSchema.strict().array().min(1),
  cases: z
    .strictObject({
      id: IdSchema,
      role: DeveloperRoleSchema,
      consentConfirmedAt: IsoDateTimeSchema,
      evidence: evidenceSchema,
    })
    .array()
    .min(1),
  references: referenceSchema.array().min(1),
});

export type ReviewedDataset = z.infer<typeof reviewedDatasetSchema>;
export type HumanReference = z.infer<typeof referenceSchema>;

export function parseReviewedDataset(input: unknown): ReviewedDataset {
  const dataset = reviewedDatasetSchema.parse(input);
  const samples = new Map(dataset.cases.map((row) => [row.id, row]));
  if (
    samples.size !== dataset.cases.length ||
    new Set(dataset.cases.map(({ evidence }) => evidence.candidateProfileId))
      .size !== samples.size ||
    new Set(dataset.references.map(({ caseId }) => caseId)).size !==
      dataset.references.length ||
    new Set(dataset.rules.map(({ role }) => role)).size !== dataset.rules.length
  )
    throw new Error(
      "Duplicate validation cases, candidates, references or rules",
    );

  for (const { evidence, role } of dataset.cases) {
    const scopedRows = [
      ...(evidence.platformSnapshots ?? []),
      ...(evidence.repositories ?? []),
      ...(evidence.deployments ?? []),
    ];
    if (
      !dataset.rules.some((rule) => rule.role === role) ||
      scopedRows.some(
        (row) =>
          row.candidateProfileId !== evidence.candidateProfileId ||
          row.collectionRunId !== evidence.collectionRunId,
      ) ||
      evidence.platformAccounts?.some(
        (row) => row.candidateProfileId !== evidence.candidateProfileId,
      )
    )
      throw new Error(
        "Missing role policy or evidence scoped to a different case",
      );
  }
  for (const { caseId, reviewedAt } of dataset.references) {
    const sample = samples.get(caseId);
    if (
      !sample ||
      Date.parse(reviewedAt) > Date.parse(sample.consentConfirmedAt)
    )
      throw new Error(
        "Unknown reference case or missing post-review consent confirmation",
      );
  }
  return dataset;
}
