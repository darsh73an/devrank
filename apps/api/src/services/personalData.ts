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
  consents: {
    select: {
      purpose: true,
      granted: true,
      policyVersion: true,
      grantedAt: true,
      withdrawnAt: true,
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
  collectionRuns: {
    select: { status: true, createdAt: true, completedAt: true },
  },
  candidateScores: {
    select: {
      role: true,
      overallScore: true,
      confidenceLevel: true,
      dataTrustScore: true,
      isInsufficientData: true,
      scoredAt: true,
      feedbackReport: { select: { summary: true, generatedAt: true } },
    },
  },
  scorecardShare: { select: { createdAt: true, expiresAt: true } },
} satisfies Prisma.CandidateProfileSelect;

export async function exportPersonalData(userId: string) {
  const data = await prisma.user.findUniqueOrThrow({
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
          jobPostings: {
            select: {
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
          },
        },
      },
      recruiterApplications: {
        select: {
          email: true,
          details: true,
          status: true,
          createdAt: true,
          reviewedAt: true,
        },
      },
      supportTickets: {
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
          replies: {
            where: { administrator: false },
            select: { message: true, createdAt: true },
          },
        },
      },
    },
  });
  const {
    candidateProfile,
    recruiterProfile,
    recruiterApplications,
    supportTickets,
    notificationPreferences,
    ...account
  } = data;

  const { id: profileId, ...retained } = candidateProfile ?? {};
  const sharingActivity = profileId
    ? await prisma.auditLog.findMany({
        where: {
          entityType: "CandidateProfile",
          entityId: profileId,
          action: { in: [...disclosures] },
        },
        select: { action: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    account,
    notificationPreferences,
    candidateProfile: candidateProfile && {
      ...retained,
      sharingActivity,
      portfolioUrl: publicLink(candidateProfile.portfolioUrl),
      linkedinUrl: publicLink(candidateProfile.linkedinUrl),
      deploymentUrls: candidateProfile.deploymentUrls
        .map(publicLink)
        .filter(Boolean),
      featuredProjects: candidateProfile.featuredProjects.map((project) => ({
        ...project,
        repositoryUrl: publicLink(project.repositoryUrl),
        demoUrl: publicLink(project.demoUrl),
      })),
      platformAccounts: candidateProfile.platformAccounts.map((platform) => ({
        platform: platform.platform,
        handle: platform.handle,
        collectionMethod: platform.collectionMethod,
        isVerified: hasDirectOwnership(platform),
        verifiedAt: platform.verifiedAt,
        lastSyncedAt: platform.lastSyncedAt,
        profileUrl: publicLink(platform.profileUrl),
        manualStats:
          ManualPlatformStatsSchema.safeParse(platform.manualStats).data ??
          null,
      })),
    },
    recruiterProfile,
    recruiterApplications: recruiterApplications.map(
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
    ),
    supportTickets,
  };
}
