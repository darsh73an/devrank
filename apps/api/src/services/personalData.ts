import { disclosures } from "./disclosures";
import { hasDirectOwnership } from "./platformOwnership";
import {
  ManualPlatformStatsSchema,
  RecruiterApplicationInputSchema,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";
import { publicLink } from "./professionalProfiles";

const candidateFields = {
  id: true,
  onboardingStep: true,
  targetRole: true,
  experienceLevel: true,
  headline: true,
  bio: true,
  location: true,
  portfolioUrl: true,
  linkedinUrl: true,
  deploymentUrls: true,
  openToWork: true,
  availability: true,
  publicProfileConsentAt: true,
  createdAt: true,
  updatedAt: true,
  professionalSkills: { select: { name: true } },
  education: {
    select: {
      institution: true,
      degree: true,
      fieldOfStudy: true,
      startDate: true,
      endDate: true,
      currentlyStudying: true,
      description: true,
    },
  },
  experience: {
    select: {
      company: true,
      position: true,
      employmentType: true,
      startDate: true,
      endDate: true,
      currentlyWorking: true,
      description: true,
    },
  },
  featuredProjects: {
    orderBy: { displayOrder: "asc" },
    select: {
      name: true,
      description: true,
      technologies: true,
      repositoryUrl: true,
      demoUrl: true,
      startDate: true,
      endDate: true,
      displayOrder: true,
    },
  },
  platformAccounts: {
    select: {
      platform: true,
      handle: true,
      profileUrl: true,
      isVerified: true,
      proofId: true,
      proofSource: true,
      providerId: true,
      proofExpiresAt: true,
      verifiedAt: true,
      lastSyncedAt: true,
      collectionMethod: true,
      manualStats: true,
    },
  },
  resume: { select: { createdAt: true, updatedAt: true } },
  scorecardShare: { select: { createdAt: true, expiresAt: true } },
} satisfies Prisma.CandidateProfileSelect;

type Write = (chunk: string) => Promise<void>;
const size = 128;

// A repeatable snapshot keeps page boundaries and nested ownership consistent.
export async function streamPersonalData(userId: string, write: Write) {
  await prisma.$transaction(
    async (tx) => {
      async function array<T>(
        name: string,
        read: (after: string | undefined) => Promise<T[]>,
        key: (row: T) => string,
        emit: (row: T) => Promise<void>,
      ) {
        await write(',"' + name + '":[');
        let after: string | undefined;
        for (;;) {
          const rows = await read(after);
          for (const row of rows) {
            if (after !== undefined) await write(",");
            await emit(row);
            after = key(row);
          }
          if (rows.length < size) break;
        }
        await write("]");
      }
      function byId<T extends { id: string }>(
        name: string,
        read: (page: {
          where: { id?: { gt: string } };
          take: number;
          orderBy: { id: "asc" };
        }) => Promise<T[]>,
        project?: (row: Omit<T, "id">) => unknown,
      ) {
        return array(
          name,
          (after) =>
            read({
              where: after ? { id: { gt: after } } : {},
              take: size,
              orderBy: { id: "asc" },
            }),
          (row) => row.id,
          async ({ id: _id, ...row }) =>
            write(JSON.stringify(project ? project(row) : row)),
        );
      }
      const open = (value: object) => JSON.stringify(value).slice(0, -1);
      const data = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          name: true,
          email: true,
          role: true,
          createdAt: true,
          notificationPreferences: {
            select: {
              evaluationCompleted: true,
              evaluationFailed: true,
              recruiterApplicationUpdates: true,
              supportTicketReplies: true,
              recruitmentActivity: true,
              platformVerificationUpdates: true,
            },
          },
          candidateProfile: { select: candidateFields },
          recruiterProfile: {
            select: {
              companyName: true,
              title: true,
              createdAt: true,
              id: true,
            },
          },
        },
      });
      const {
        candidateProfile,
        recruiterProfile,
        notificationPreferences,
        ...account
      } = data;

      const { id: profileId, ...retained } = candidateProfile ?? {};
      await write(
        open({
          version: 1,
          exportedAt: new Date().toISOString(),
          account,
          notificationPreferences,
        }),
      );
      await write(',"candidateProfile":');
      if (candidateProfile && profileId) {
        await write(
          open({
            ...retained,
            portfolioUrl: publicLink(candidateProfile.portfolioUrl),
            linkedinUrl: publicLink(candidateProfile.linkedinUrl),
            deploymentUrls: candidateProfile.deploymentUrls
              .map(publicLink)
              .filter(Boolean),
            featuredProjects: candidateProfile.featuredProjects.map(
              (project) => ({
                ...project,
                repositoryUrl: publicLink(project.repositoryUrl),
                demoUrl: publicLink(project.demoUrl),
              }),
            ),
            platformAccounts: candidateProfile.platformAccounts.map(
              (platform) => ({
                platform: platform.platform,
                handle: platform.handle,
                collectionMethod: platform.collectionMethod,
                isVerified: hasDirectOwnership(platform),
                verifiedAt: platform.verifiedAt,
                lastSyncedAt: platform.lastSyncedAt,
                profileUrl: publicLink(platform.profileUrl),
                manualStats:
                  ManualPlatformStatsSchema.safeParse(platform.manualStats)
                    .data ?? null,
              }),
            ),
          }),
        );
        const candidateProfileId = profileId;
        await byId("consents", (page) =>
          tx.candidateConsent.findMany({
            ...page,
            where: { ...page.where, candidateProfileId },
            select: {
              id: true,
              purpose: true,
              granted: true,
              policyVersion: true,
              grantedAt: true,
              withdrawnAt: true,
            },
          }),
        );
        await byId("collectionRuns", (page) =>
          tx.collectionRun.findMany({
            ...page,
            where: { ...page.where, candidateProfileId },
            select: {
              id: true,
              status: true,
              createdAt: true,
              completedAt: true,
            },
          }),
        );
        await byId("candidateScores", (page) =>
          tx.candidateScore.findMany({
            ...page,
            where: { ...page.where, candidateProfileId },
            select: {
              id: true,
              role: true,
              overallScore: true,
              confidenceLevel: true,
              dataTrustScore: true,
              isInsufficientData: true,
              scoredAt: true,
              feedbackReport: { select: { summary: true, generatedAt: true } },
            },
          }),
        );
        await array(
          "sharingActivity",
          (after) =>
            tx.auditLog.findMany({
              where: {
                entityType: "CandidateProfile",
                entityId: profileId,
                action: { in: [...disclosures] },
              },
              select: { id: true, action: true, createdAt: true },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: size,
              ...(after && { cursor: { id: after }, skip: 1 }),
            }),
          (row) => row.id,
          ({ action, createdAt }) =>
            write(JSON.stringify({ action, createdAt })),
        );
        await write("}");
      } else await write("null");
      await write(',"recruiterProfile":');
      if (recruiterProfile) {
        const { id: recruiterProfileId, ...profile } = recruiterProfile;
        await write(open(profile));
        await byId("jobPostings", (page) =>
          tx.jobPosting.findMany({
            ...page,
            where: { ...page.where, recruiterProfileId },
            select: {
              id: true,
              title: true,
              description: true,
              targetRole: true,
              experienceLevel: true,
              location: true,
              isRemote: true,
              minScore: true,
              requiredSkills: true,
              acceptedReadiness: true,
              blindReview: true,
              status: true,
              createdAt: true,
              updatedAt: true,
            },
          }),
        );
        await write("}");
      } else await write("null");
      await byId(
        "recruiterApplications",
        (page) =>
          tx.recruiterApplication.findMany({
            ...page,
            where: { ...page.where, userId },
            select: {
              id: true,
              email: true,
              details: true,
              status: true,
              createdAt: true,
              reviewedAt: true,
            },
          }),
        ({ details, ...application }) => {
          const submitted =
            RecruiterApplicationInputSchema.safeParse(details).data;
          return {
            ...application,
            details: submitted
              ? {
                  ...submitted,
                  website: publicLink(submitted.website),
                  linkedin: publicLink(submitted.linkedin),
                  companyLinkedin: publicLink(submitted.companyLinkedin),
                }
              : null,
          };
        },
      );

      await array(
        "supportTickets",
        (after) =>
          tx.supportTicket.findMany({
            where: {
              ownerId: userId,
              ...(after && { reference: { gt: after } }),
            },
            orderBy: { reference: "asc" },
            take: size,
            select: {
              reference: true,
              name: true,
              email: true,
              category: true,
              subject: true,
              message: true,
              status: true,
              createdAt: true,
              resolvedAt: true,
            },
          }),
        (row) => row.reference,
        async (ticket) => {
          await write(open(ticket));
          await byId("replies", (page) =>
            tx.supportReply.findMany({
              ...page,
              where: {
                ...page.where,
                reference: ticket.reference,
                administrator: false,
              },
              select: { id: true, message: true, createdAt: true },
            }),
          );
          await write("}");
        },
      );
    },
    { isolationLevel: "RepeatableRead", timeout: 60_000 },
  );
  await write("}");
}
