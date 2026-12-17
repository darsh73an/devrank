import { hasDirectOwnership } from "./platformOwnership";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ProfessionalCompletenessSchema,
  ProfessionalLinkSchema,
  ProfessionalProfileSectionSchema,
  ProfessionalVisibilitySchema,
  PublicProfessionalProfileSchema,
  professionalText,
} from "@devrank/contracts";
import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";
import {
  lockCandidateProfileForSharing,
  withCandidateProfile,
} from "./candidateProfiles";

// Shared by owner, preview and anonymous reads. Select only professional fields.
const profileSelect = {
  headline: true,
  bio: true,
  location: true,
  portfolioUrl: true,
  linkedinUrl: true,
  availability: true,
  openToWork: true,
  user: { select: { name: true } },
  platformAccounts: {
    where: { platform: "github" },
    select: {
      handle: true,
      isVerified: true,
      platform: true,
      proofId: true,
      proofSource: true,
      proofExpiresAt: true,
      providerId: true,
      verifiedAt: true,
    },
  },
  professionalSkills: {
    select: { id: true, name: true },
    orderBy: { normalizedName: "asc" },
  },
  education: {
    select: {
      id: true,
      institution: true,
      degree: true,
      fieldOfStudy: true,
      startDate: true,
      endDate: true,
      currentlyStudying: true,
      description: true,
    },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  },
  experience: {
    select: {
      id: true,
      company: true,
      position: true,
      employmentType: true,
      startDate: true,
      endDate: true,
      currentlyWorking: true,
      description: true,
    },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  },
  featuredProjects: {
    select: {
      id: true,
      name: true,
      description: true,
      technologies: true,
      repositoryUrl: true,
      demoUrl: true,
      startDate: true,
      endDate: true,
      displayOrder: true,
    },
    orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.CandidateProfileSelect;
const visibilitySelect = {
  publicProfileId: true,
  publicProfileConsentAt: true,
} as const;
const ownerSelect = { ...profileSelect, ...visibilitySelect };
type SelectedProfile = Prisma.CandidateProfileGetPayload<{
  select: typeof profileSelect;
}>;
type OwnerProfile = Prisma.CandidateProfileGetPayload<{
  select: typeof ownerSelect;
}>;
type Visibility = z.infer<typeof ProfessionalVisibilitySchema>;
type Section = z.infer<typeof ProfessionalProfileSectionSchema>;
type Completeness = z.infer<typeof ProfessionalCompletenessSchema>;

export const profileNotFound = () =>
  Object.assign(new Error("Professional profile not found"), { status: 404 });
export const publicProfileNotFound = () =>
  Object.assign(new Error("Public professional profile not found"), {
    status: 404,
  });

function optionalValue<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}

export function publicLink(input: string | null) {
  const value = optionalValue(ProfessionalLinkSchema, input);
  if (!value) return null;
  const link = new URL(value);
  link.search = "";
  link.hash = "";
  return link.toString();
}

const selfReported = "self_reported" as const;
function serializeDates<
  T extends { startDate: Date | null; endDate: Date | null },
>(record: T) {
  const { startDate, endDate, ...fields } = record;
  return {
    ...fields,
    startDate: startDate?.toISOString().slice(0, 10) ?? null,
    endDate: endDate?.toISOString().slice(0, 10) ?? null,
  };
}

export function serializeProfessionalEducation(
  record: SelectedProfile["education"][number],
) {
  return {
    ...serializeDates(record),
    startDate: record.startDate.toISOString().slice(0, 10),
  };
}

export function serializeProfessionalExperience(
  record: SelectedProfile["experience"][number],
) {
  return {
    ...serializeDates(record),
    startDate: record.startDate.toISOString().slice(0, 10),
  };
}

export function serializeProfessionalProject(
  record: SelectedProfile["featuredProjects"][number],
) {
  return { ...serializeDates(record), source: selfReported };
}

export function serializeProfessionalSkill(
  record: SelectedProfile["professionalSkills"][number],
) {
  return { id: record.id, name: record.name, source: selfReported };
}

function serializeProfile(profile: SelectedProfile) {
  const account = profile.platformAccounts[0];
  const handle = optionalValue(
    z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i),
    account?.handle,
  );
  return {
    name: profile.user.name,
    headline: profile.headline,
    bio: profile.bio,
    location: profile.location,
    portfolioUrl: profile.portfolioUrl,
    linkedinUrl: profile.linkedinUrl,
    availability: profile.availability,
    openToWork: profile.openToWork,
    github:
      handle && account
        ? {
            handle,
            url: `https://github.com/${handle}`,
            isVerified: hasDirectOwnership(account),
          }
        : null,
    skills: profile.professionalSkills.map(serializeProfessionalSkill),
    education: profile.education.map(serializeProfessionalEducation),
    experience: profile.experience.map(serializeProfessionalExperience),
    featuredProjects: profile.featuredProjects.map(
      serializeProfessionalProject,
    ),
  };
}

function publicRepresentation(profile: SelectedProfile) {
  const data = serializeProfile(profile);
  // Older onboarding writes used looser validation for bio, location and portfolio.
  return PublicProfessionalProfileSchema.parse({
    ...data,
    name: optionalValue(professionalText(200), data.name),
    bio: optionalValue(professionalText(1000), data.bio),
    location: optionalValue(professionalText(120), data.location),
    portfolioUrl: publicLink(data.portfolioUrl),
    linkedinUrl: publicLink(data.linkedinUrl),
    github: data.github?.isVerified ? data.github : null,
    featuredProjects: data.featuredProjects.map((project) => ({
      ...project,
      repositoryUrl: publicLink(project.repositoryUrl),
      demoUrl: publicLink(project.demoUrl),
    })),
  });
}

function calculateCompleteness(
  profile: ReturnType<typeof serializeProfile>,
): Completeness {
  const sections: Record<Section, [boolean, string]> = {
    headline: [
      !!profile.headline,
      "Add a headline that describes your work or goals.",
    ],
    bio: [
      !!optionalValue(professionalText(1000), profile.bio),
      "Write a short bio about your interests and strengths.",
    ],
    location: [
      !!optionalValue(professionalText(120), profile.location),
      "Add a city, region, or remote preference.",
    ],
    skills: [
      profile.skills.length > 0,
      "Add a technical skill you can discuss.",
    ],
    background: [
      !!(
        profile.education.length ||
        profile.experience.length ||
        profile.featuredProjects.length
      ),
      "Add an education record, a featured project, or work or internship experience.",
    ],
    links: [
      !!(
        publicLink(profile.portfolioUrl) ||
        profile.linkedinUrl ||
        profile.github
      ),
      "Add a portfolio or LinkedIn URL, or link a GitHub account.",
    ],
    availability: [
      profile.availability !== null,
      "Set your employment availability.",
    ],
  };
  const completedSections: Section[] = [];
  const recommendations: Completeness["recommendations"] = [];
  for (const section of ProfessionalProfileSectionSchema.options) {
    const [completed, message] = sections[section];
    if (completed) completedSections.push(section);
    else recommendations.push({ section, message });
  }
  return {
    percentage: Math.round(
      (completedSections.length * 100) /
        ProfessionalProfileSectionSchema.options.length,
    ),
    completedSections,
    missingSections: recommendations.map(({ section }) => section),
    recommendations,
  };
}

function serializeVisibility(
  profile: Pick<OwnerProfile, keyof typeof visibilitySelect>,
): Visibility {
  const { publicProfileId, publicProfileConsentAt } = profile;
  return publicProfileId && publicProfileConsentAt
    ? {
        visibility: "public",
        publicId: publicProfileId,
        consentedAt: publicProfileConsentAt.toISOString(),
      }
    : { visibility: "private", publicId: null, consentedAt: null };
}

export function serializeOwnerProfessionalProfile(
  profile: OwnerProfile,
  imageUrl?: string,
) {
  const data = serializeProfile(profile);
  return {
    ...data,
    imageUrl: optionalValue(ProfessionalLinkSchema, imageUrl),
    portfolioUrl: optionalValue(ProfessionalLinkSchema, data.portfolioUrl),
    visibility: serializeVisibility(profile),
    completeness: calculateCompleteness(data),
  };
}

export async function findOwnerProfessionalProfile(
  userId: string,
  tx?: Prisma.TransactionClient,
) {
  const profile = tx
    ? await loadTransactionalProfile(tx, { userId })
    : await prisma.candidateProfile.findUnique({
        where: { userId },
        select: ownerSelect,
      });
  if (!profile) throw profileNotFound();
  return profile;
}

async function loadTransactionalProfile(
  tx: Prisma.TransactionClient,
  where: Prisma.CandidateProfileWhereUniqueInput,
): Promise<OwnerProfile | null> {
  const {
    platformAccounts,
    professionalSkills,
    education,
    experience,
    featuredProjects,
    ...fields
  } = ownerSelect;
  const profile = await tx.candidateProfile.findUnique({
    where,
    select: { ...fields, id: true },
  });
  if (!profile) return null;
  const scope = { candidateProfileId: profile.id };
  // Prisma's nested selects can issue overlapping queries on the transaction's pg client.
  return {
    ...profile,
    platformAccounts: await tx.platformAccount.findMany({
      ...platformAccounts,
      where: { ...platformAccounts.where, ...scope },
    }),
    professionalSkills: await tx.candidateSkill.findMany({
      ...professionalSkills,
      where: scope,
    }),
    education: await tx.candidateEducation.findMany({
      ...education,
      where: scope,
    }),
    experience: await tx.candidateExperience.findMany({
      ...experience,
      where: scope,
    }),
    featuredProjects: await tx.candidateFeaturedProject.findMany({
      ...featuredProjects,
      where: scope,
    }),
  };
}

export async function getProfessionalProfileSummary(userId: string) {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: {
      ...profileSelect,
      id: true,
      professionalSkills: { ...profileSelect.professionalSkills, take: 1 },
      education: { ...profileSelect.education, take: 1 },
      experience: { ...profileSelect.experience, take: 1 },
      featuredProjects: { ...profileSelect.featuredProjects, take: 1 },
    },
  });
  if (!profile) throw profileNotFound();
  const data = serializeProfile(profile);
  return {
    id: profile.id,
    headline: data.headline,
    completeness: calculateCompleteness(data),
  };
}

export async function getProfessionalVisibility(userId: string) {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: visibilitySelect,
  });
  if (!profile) throw profileNotFound();
  return serializeVisibility(profile);
}

export function setProfessionalVisibility(userId: string, publish: boolean) {
  return withCandidateProfile(userId, async (tx, id) => {
    const current = await tx.candidateProfile.findUniqueOrThrow({
      where: { id },
      select: visibilitySelect,
    });
    if (Boolean(current.publicProfileId) === publish)
      return serializeVisibility(current);
    const profile = await tx.candidateProfile.update({
      where: { id },
      data: {
        publicProfileId: publish ? randomUUID() : null,
        publicProfileConsentAt: publish ? new Date() : null,
      },
      select: visibilitySelect,
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: publish
          ? "candidate.professional_profile_published"
          : "candidate.professional_profile_unpublished",
        entityType: "CandidateProfile",
        entityId: id,
      },
    });
    return serializeVisibility(profile);
  });
}

export async function previewProfessionalProfile(userId: string) {
  return publicRepresentation(await findOwnerProfessionalProfile(userId));
}

export function getPublicProfessionalProfile(publicId: string) {
  return prisma.$transaction(async (tx) => {
    const match = await tx.candidateProfile.findUnique({
      where: {
        publicProfileId: publicId,
        publicProfileConsentAt: { not: null },
        user: { role: "candidate" },
      },
      select: { id: true },
    });
    if (!match || !(await lockCandidateProfileForSharing(tx, match.id)))
      throw publicProfileNotFound();
    // Resolve again after the lock in case visibility was revoked or the link rotated.
    const profile = await loadTransactionalProfile(tx, {
      publicProfileId: publicId,
      publicProfileConsentAt: { not: null },
      user: { role: "candidate" },
    });
    if (!profile) throw publicProfileNotFound();
    return publicRepresentation(profile);
  });
}
