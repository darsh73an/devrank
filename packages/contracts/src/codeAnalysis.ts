import { z } from "zod";
import { IdSchema, NonEmptyStringSchema } from "./common";

export const CodeAnalysisCategorySchema = z.enum([
  "implementation",
  "architecture",
  "testing",
  "maintainability",
]);

/** Advisory repository analysis stored with a completed collection run. */
export const CodeAnalysisReportSchema = z.strictObject({
  repositoryEvidenceId: IdSchema,
  commitSha: z.string().regex(/^[a-f0-9]{40}$/i),
  treeSha: z.string().regex(/^[a-f0-9]{40}$/i),
  filesAnalyzed: z.number().int().min(0).max(16),
  source: z.enum(["openai", "deterministic"]),
  modelVersion: NonEmptyStringSchema,
  findings: z
    .array(
      z.strictObject({
        category: CodeAnalysisCategorySchema,
        detail: NonEmptyStringSchema,
        file: z.strictObject({
          path: z.string().min(1).max(240),
          blobSha: z.string().regex(/^[a-f0-9]{40}$/i),
        }),
      }),
    )
    .max(8),
});

export type CodeAnalysisReport = z.infer<typeof CodeAnalysisReportSchema>;
