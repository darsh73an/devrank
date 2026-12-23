import {
  IsoDateTimeSchema,
  RepositoryDetectedSignalsSchema,
} from "@devrank/contracts";
import { z } from "zod";
import { codeSampleSchema } from "../../code-analysis/sample";
import { gitShaSchema, type analyzeRepository } from "./repositoryAnalyzer";
import { sourceSignatureSchema } from "./repositoryQualitySignals";
import { signalWeights, type Signal } from "./repositorySignals";

export type RepositoryAnalysis = Awaited<
  ReturnType<typeof analyzeRepository>
> & {
  scannedAt: string;
};

export type RepositoryRevision = {
  repositoryId: number;
  repoFullName: string;
  defaultBranch: string;
  commitSha: string;
  treeSha: string;
};

export type RepositoryAnalysisCache = (
  revision: RepositoryRevision,
  load: () => Promise<RepositoryAnalysis>,
) => Promise<RepositoryAnalysis>;

const signal = z.enum(Object.keys(signalWeights) as Signal[]);
const file = z.object({
  path: z.string().min(1).max(4096),
  blobSha: gitShaSchema,
});
const technology = z.enum([
  "React",
  "Next.js",
  "Vue",
  "Angular",
  "Express",
  "NestJS",
  "FastAPI",
  "Django",
  "Spring",
  "PostgreSQL",
  "MySQL",
  "SQLite",
  "MongoDB",
  "Prisma",
]);
const analysisSchema = z.object({
  scannedAt: IsoDateTimeSchema,
  sourceSignature: sourceSignatureSchema.nullable(),
  qualityScore: z.number().min(0).max(100),
  qualityExclusion: z
    .object({
      reason: z.enum(["empty_repository", "starter_template"]),
      files: file.array(),
    })
    .nullable(),
  detectedSignals: z.object({
    ...RepositoryDetectedSignalsSchema.shape,
    frontendFrameworks: technology.array(),
    backendFrameworks: technology.array(),
    databases: technology.array(),
    signals: signal.array(),
    hasDatabaseSchema: z.boolean(),
    hasMigrations: z.boolean(),
    hasUnitTests: z.boolean(),
    hasIntegrationTests: z.boolean(),
    hasDockerfile: z.boolean(),
    hasCompose: z.boolean(),
    hasLinting: z.boolean(),
    hasTypeChecking: z.boolean(),
    hasArchitectureDocs: z.boolean(),
    hasArchitectureLayout: z.boolean(),
    scanStatus: z.enum(["complete", "empty"]),
    signalAvailability: z.record(signal, z.enum(["present", "missing"])),
    incompleteSignals: z.tuple([]),
    qualityScoreIsLowerBound: z.literal(false),
    issues: z.tuple([]),
    codeSample: codeSampleSchema.optional(),
    rejectedFiles: file
      .extend({
        reason: z.enum(["placeholder_content", "unsupported_signal"]),
      })
      .array(),
    provenance: z.object({
      source: z.enum(["github_rest", "gitlab_rest"]),
      defaultBranch: z.string(),
      commitSha: gitShaSchema,
      treeSha: gitShaSchema,
      files: file
        .extend({
          signal,
          value: technology.optional(),
          basis: z.enum(["file_contents", "tree_path"]),
        })
        .array(),
    }),
  }),
});

export function readRepositoryAnalysis(
  value: unknown,
  revision: RepositoryRevision,
  source: "github_rest" | "gitlab_rest" = "github_rest",
): RepositoryAnalysis | undefined {
  const analysis = analysisSchema.safeParse(value).data;
  if (!analysis) return;
  const { detectedSignals } = analysis;
  const { provenance, signals } = detectedSignals;
  if (
    provenance.source !== source ||
    provenance.commitSha !== revision.commitSha ||
    provenance.treeSha !== revision.treeSha ||
    provenance.defaultBranch !== revision.defaultBranch ||
    analysis.qualityScore !==
      [...new Set(signals)].reduce((sum, key) => sum + signalWeights[key], 0) ||
    Object.keys(detectedSignals.signalAvailability).length !==
      Object.keys(signalWeights).length ||
    signals.some((key) => detectedSignals.signalAvailability[key] !== "present")
  )
    return;
  return {
    ...analysis,
    detectedSignals: {
      ...detectedSignals,
      provenance: {
        ...provenance,
        files: provenance.files.map((file) => ({
          ...file,
          evidenceKey: JSON.stringify([
            file.signal,
            file.value ?? null,
            file.blobSha,
            file.basis === "tree_path" ? file.path : null,
          ]),
          url: `https://${source === "github_rest" ? "github" : "gitlab"}.com/${revision.repoFullName}${source === "github_rest" ? "" : "/-"}/blob/${revision.commitSha}/${file.path.split("/").map(encodeURIComponent).join("/")}`,
        })),
      },
    },
  };
}
