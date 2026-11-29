import { IdSchema } from "@devrank/contracts";
import { z } from "zod";
import { accountRevision, type EvidenceCache } from "../collection/cache";
import type { RunScope } from "../collection/state";
import { gitShaSchema } from "../collectors/github/repositoryAnalyzer";
import type { Prisma, PrismaClient } from "../prisma";
import type { CodeAnalysis } from "./review";
import { codeSampleSchema } from "./sample";

const scoreProvenance = z.object({
  provenance: z.object({ repositoryEvidenceIds: z.array(IdSchema).max(100) }),
});
const scannedEvidence = z.object({
  accountRevision: z.string(),
  deduplicationKey: z.string(),
  provenance: z.object({
    source: z.literal("github_rest"),
    commitSha: gitShaSchema,
    treeSha: gitShaSchema,
  }),
  codeSample: codeSampleSchema,
});
class GithubAccountChanged extends Error {}

export async function reviewCollectionRepositories(options: {
  client: PrismaClient;
  scope: RunScope;
  scoreId: string;
  service: CodeAnalysis;
  cache: EvidenceCache;
  checkConsent: () => Promise<void>;
  signal: AbortSignal;
}) {
  const { client, scope, scoreId, service, cache, checkConsent, signal } =
    options;
  if (!service.maxRepositories) return;

  function readAccount(db: Prisma.TransactionClient) {
    return db.platformAccount.findUnique({
      where: {
        candidateProfileId_platform: {
          candidateProfileId: scope.candidateProfileId,
          platform: "github",
        },
      },
      select: {
        id: true,
        handle: true,
        updatedAt: true,
        collectionMethod: true,
      },
    });
  }
  await checkConsent();
  const [score, account] = await Promise.all([
    client.candidateScore.findFirst({
      where: { ...scope, id: scoreId },
      select: { evidenceSummary: true },
    }),
    readAccount(client),
  ]);
  const ids = scoreProvenance.safeParse(score?.evidenceSummary).data?.provenance
    .repositoryEvidenceIds;
  if (!account || account.collectionMethod === "manual_entry" || !ids?.length)
    return;
  const revision = accountRevision(account);
  const owner = account.handle.toLowerCase();

  async function isCurrent(db: Prisma.TransactionClient) {
    const current = await readAccount(db);
    return !!current && accountRevision(current) === revision;
  }
  async function checkAccess() {
    await checkConsent();
    if (!(await isCurrent(client))) throw new GithubAccountChanged();
    signal.throwIfAborted();
  }

  const repositories = await client.repositoryEvidence.findMany({
    where: { ...scope, id: { in: ids }, isFork: false, isDuplicate: false },
    select: { id: true, repoFullName: true, detectedSignals: true },
    orderBy: [{ qualityScore: "desc" }, { repoFullName: "asc" }, { id: "asc" }],
  });
  const reports = [];
  try {
    for (const row of repositories) {
      if (reports.length >= service.maxRepositories) break;
      if (row.repoFullName.split("/")[0]?.toLowerCase() !== owner) continue;
      const { data } = scannedEvidence.safeParse(row.detectedSignals);
      if (!data || data.accountRevision !== revision) continue;
      const { commitSha, treeSha } = data.provenance;
      if (data.deduplicationKey !== `github-tree:${treeSha.toLowerCase()}`)
        continue;
      const { maxFiles, maxFileBytes, maxTotalBytes } = service.limits;
      const sample = data.codeSample;
      if (
        sample.length > maxFiles ||
        sample.some(({ size }) => size > maxFileBytes) ||
        sample.reduce((total, { size }) => total + size, 0) > maxTotalBytes
      )
        continue;
      await checkAccess();
      reports.push(
        await service.review(
          {
            repositoryEvidenceId: row.id,
            repoFullName: row.repoFullName,
            accountRevision: revision,
            commitSha,
            treeSha,
            sample,
          },
          cache,
          checkAccess,
          signal,
        ),
      );
    }
  } catch (error) {
    if (error instanceof GithubAccountChanged) return;
    throw error;
  }
  if (reports.length) return { reports, isCurrent };
}
