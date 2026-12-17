import {
  assessmentEligibility,
  readSupportedScores,
  requireEligibleAssessment,
} from "./assessmentEligibility";
import { createHash, randomBytes } from "node:crypto";
import {
  CandidateEvidenceSummarySchema,
  CandidateScoreSchema,
  CreateScorecardShareSchema,
  OwnershipAttributionSchema,
  PublicScorecardSchema,
  ScorecardShareSchema,
  ScorecardTokenSchema,
} from "@devrank/contracts";
import { z } from "zod";
import { prisma } from "../db";
import { candidateConsentGranted } from "./candidateConsents";
import {
  lockCandidateProfileForSharing,
  withCandidateProfile,
} from "./candidateProfiles";
import {
  findReportScore,
  presentScore,
  loadAssessmentEvidence,
} from "./candidateReports";

const defaultLifetime = () =>
  z.coerce
    .number()
    .int()
    .min(60)
    .max(30 * 86_400)
    .catch(86_400)
    .parse(process.env.SCORECARD_DEFAULT_TTL_SECONDS);
const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const notFound = () =>
  Object.assign(new Error("Scorecard not found"), { status: 404 });

export function publishScorecard(
  userId: string,
  input: z.infer<typeof CreateScorecardShareSchema>,
) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    if (
      !(await candidateConsentGranted(
        tx,
        candidateProfileId,
        "scorecard_sharing",
      ))
    )
      throw Object.assign(new Error("Scorecard sharing consent is required"), {
        status: 403,
        code: "CONSENT_REQUIRED",
      });
    const score = await findReportScore(tx, candidateProfileId, {
      scoreId: input.scoreId,
    });
    if (!score) throw notFound();
    await requireEligibleAssessment(tx, score.id, "scorecard_sharing");
    const token = randomBytes(32).toString("base64url");
    const createdAt = new Date();
    const expiresAt = new Date(
      createdAt.getTime() +
        (input.expiresInSeconds ?? defaultLifetime()) * 1_000,
    );
    const link = {
      candidateScoreId: score.id,
      tokenHash: tokenHash(token),
      expiresAt,
      createdAt,
    };
    await tx.scorecardShare.upsert({
      where: { candidateProfileId },
      create: { ...link, candidateProfileId },
      update: link,
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "candidate.scorecard_published",
        entityType: "CandidateProfile",
        entityId: candidateProfileId,
        metadata: {
          candidateScoreId: score.id,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });
    return ScorecardShareSchema.parse({
      token,
      path: `/api/v1/public/scorecards/${token}`,
      expiresAt: expiresAt.toISOString(),
    });
  });
}

export function getScorecardShareStatus(userId: string) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const link = await tx.scorecardShare.findFirst({
      where: { candidateProfileId, expiresAt: { gt: new Date() } },
      select: { expiresAt: true, candidateScoreId: true },
    });
    if (
      !link ||
      !(await candidateConsentGranted(
        tx,
        candidateProfileId,
        "scorecard_sharing",
      ))
    )
      return { activeLink: null };
    return {
      activeLink: {
        scoreId: link.candidateScoreId,
        expiresAt: link.expiresAt.toISOString(),
      },
    };
  });
}

export function revokeScorecard(userId: string) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const result = await tx.scorecardShare.deleteMany({
      where: { candidateProfileId },
    });
    if (result.count)
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "candidate.scorecard_revoked",
          entityType: "CandidateProfile",
          entityId: candidateProfileId,
        },
      });
  });
}

export async function getPublicScorecard(value: unknown) {
  const token = ScorecardTokenSchema.safeParse(value).data;
  if (!token) throw notFound();
  const hash = tokenHash(token);
  const found = await prisma.scorecardShare.findUnique({
    where: { tokenHash: hash },
    select: { candidateProfileId: true },
  });
  if (!found) throw notFound();
  const { candidateProfileId } = found;
  return prisma.$transaction(async (tx) => {
    if (!(await lockCandidateProfileForSharing(tx, candidateProfileId)))
      throw notFound();
    const link = await tx.scorecardShare.findFirst({
      where: {
        candidateProfileId,
        tokenHash: hash,
        expiresAt: { gt: new Date() },
      },
      select: { expiresAt: true, candidateScoreId: true },
    });
    if (
      !link ||
      !(await candidateConsentGranted(
        tx,
        candidateProfileId,
        "scorecard_sharing",
      ))
    )
      throw notFound();
    const score = await findReportScore(tx, candidateProfileId, {
      scoreId: link.candidateScoreId,
    });
    if (!score || link.expiresAt.getTime() <= Date.now()) throw notFound();
    const eligibility = await assessmentEligibility(
      tx,
      [score.id],
      "scorecard_sharing",
    );
    const reason = eligibility.get(score.id);
    if (reason === undefined) throw notFound();
    const [external] = await readSupportedScores(tx, [score.id]);
    if (!reason && !external) throw notFound();
    const visible = external ?? score;
    const evidence =
      !reason && external
        ? (await loadAssessmentEvidence(tx, [external])).byScore.get(score.id)
            ?.evidence
        : undefined;
    const summary = CandidateEvidenceSummarySchema.safeParse(
      visible.evidenceSummary,
    ).data;
    const attribution = OwnershipAttributionSchema.safeParse(
      summary?.ownershipAttribution,
    ).data;
    const components = CandidateScoreSchema.shape.componentBreakdown.safeParse(
      visible.componentBreakdown,
    ).data;
    return PublicScorecardSchema.parse({
      ...presentScore(visible),
      assessmentWithheldReason: reason,
      ...(reason
        ? {
            overallScore: null,
            dataTrustScore: null,
            confidenceLevel: null,
            readiness: null,
            isInsufficientData: true,
          }
        : {
            freshness: evidence?.evidenceTrust.freshness,
            scoringVersion: summary?.scoringVersion,
            scoringRuleVersion: summary?.scoringRuleVersion,
            verifiedOwnershipPlatforms: attribution?.bindings.map(
              ({ platform }) => platform,
            ),
            componentCoverage: components && {
              observed: components.filter(({ isAvailable }) => isAvailable)
                .length,
              total: components.length,
            },
          }),
      expiresAt: link.expiresAt.toISOString(),
    });
  });
}
