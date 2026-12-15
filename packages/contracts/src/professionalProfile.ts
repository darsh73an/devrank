import { z } from "zod";
import { HttpUrlSchema, IdSchema, IsoDateTimeSchema } from "./common";

export const PROFESSIONAL_PROFILE_LIMITS = {
  skills: 40,
  education: 10,
  experience: 20,
  featuredProjects: 12,
} as const;

export const professionalText = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .refine(
      (value) => !/[<>\p{Cc}]/u.test(value.replace(/[\t\n\r]/g, "")),
      "Use plain text",
    );

export const ProfessionalLinkSchema = z
  .string()
  .trim()
  .max(2048)
  .regex(/^[^\s\p{Cc}<>"`\\]+$/u, "Use a valid link")
  .pipe(HttpUrlSchema)
  .refine((value) => {
    const { username, password } = new URL(value);
    return !username && !password;
  }, "Links cannot contain credentials");

const LinkedinLinkSchema = ProfessionalLinkSchema.refine((value) => {
  const { hostname, protocol, port, pathname } = new URL(value);
  return (
    protocol === "https:" &&
    !port &&
    (hostname === "linkedin.com" || hostname === "www.linkedin.com") &&
    /^\/in\/[a-z0-9%-]+\/?$/i.test(pathname)
  );
}, "Use an HTTPS LinkedIn profile URL");

const availability = z.enum([
  "immediate",
  "within_one_month",
  "within_three_months",
  "flexible",
  "unavailable",
]);
const employmentType = z.enum([
  "full_time",
  "part_time",
  "contract",
  "freelance",
  "internship",
  "apprenticeship",
  "volunteer",
  "other",
]);

export const UpdateProfessionalProfileSchema = z
  .strictObject({
    headline: professionalText(120).nullable().optional(),
    bio: professionalText(1000).nullable().optional(),
    location: professionalText(120).nullable().optional(),
    portfolioUrl: ProfessionalLinkSchema.nullable().optional(),
    linkedinUrl: LinkedinLinkSchema.nullable().optional(),
    availability: availability.nullable().optional(),
    openToWork: z.boolean().optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide a profile field to update",
  );

export const normalizeSkillName = (value: string) =>
  value.normalize("NFKC").toLowerCase();
const skillName = z
  .string()
  .max(240)
  .transform((value) => value.normalize("NFKC").trim().replace(/\s+/gu, " "))
  .pipe(professionalText(80))
  .refine(
    (value) => normalizeSkillName(value).length <= 80,
    "Skill name is too long after normalization",
  );

export const ProfessionalSkillInputSchema = z.strictObject({ name: skillName });
const skill = z.object({
  name: z.string(),
  source: z.literal("self_reported"),
});
export const ProfessionalSkillSchema = skill.extend({ id: IdSchema });

const date = z.iso
  .date()
  .refine((value) => value >= "0001-01-01", "Use a date in year 0001 or later");
const dates = { startDate: date, endDate: date.nullable() };
const education = z.object({
  institution: professionalText(160),
  degree: professionalText(120),
  fieldOfStudy: professionalText(120),
  ...dates,
  currentlyStudying: z.boolean(),
  description: professionalText(1000).nullable(),
});
const experience = z.object({
  company: professionalText(160),
  position: professionalText(120),
  employmentType,
  ...dates,
  currentlyWorking: z.boolean(),
  description: professionalText(1000).nullable(),
});

function validEndDate(
  { startDate, endDate }: { startDate: string | null; endDate: string | null },
  current = false,
) {
  return !endDate || (!current && !!startDate && endDate >= startDate);
}

const endDateError = {
  path: ["endDate"],
  message:
    "An end date requires a start date on or before it and a record that has ended",
};
const dateDefaults = { endDate: dates.endDate.default(null) };

export const ProfessionalEducationInputSchema = z
  .strictObject({
    ...education.shape,
    ...dateDefaults,
    currentlyStudying: z.boolean().default(false),
    description: education.shape.description.default(null),
  })
  .refine(
    (value) => validEndDate(value, value.currentlyStudying),
    endDateError,
  );

export const ProfessionalExperienceInputSchema = z
  .strictObject({
    ...experience.shape,
    ...dateDefaults,
    currentlyWorking: z.boolean().default(false),
    description: experience.shape.description.default(null),
  })
  .refine((value) => validEndDate(value, value.currentlyWorking), endDateError);
export const ProfessionalEducationSchema = education.extend({ id: IdSchema });
export const ProfessionalExperienceSchema = experience.extend({ id: IdSchema });

const project = z.object({
  name: professionalText(120),
  description: professionalText(500),
  technologies: z.array(skillName).max(15),
  repositoryUrl: ProfessionalLinkSchema.nullable(),
  demoUrl: ProfessionalLinkSchema.nullable(),
  startDate: date.nullable(),
  endDate: dates.endDate,
  displayOrder: z.number().int().min(0).max(999),
});
export const ProfessionalProjectInputSchema = z
  .strictObject({
    ...project.shape,
    ...dateDefaults,
    startDate: project.shape.startDate.default(null),
    technologies: project.shape.technologies
      .default([])
      .refine(
        (names) => new Set(names.map(normalizeSkillName)).size === names.length,
        "Use each technology only once",
      ),
    repositoryUrl: project.shape.repositoryUrl.default(null),
    demoUrl: project.shape.demoUrl.default(null),
    displayOrder: project.shape.displayOrder.default(0),
  })
  .refine((value) => validEndDate(value), endDateError);
const reportedProject = project.extend({ source: z.literal("self_reported") });
export const ProfessionalProjectSchema = reportedProject.extend({
  id: IdSchema,
});

export const ProfessionalProfileSectionSchema = z.enum([
  "headline",
  "bio",
  "location",
  "skills",
  "background",
  "links",
  "availability",
]);
export const ProfessionalCompletenessSchema = z.object({
  percentage: z.number().int().min(0).max(100),
  completedSections: z.array(ProfessionalProfileSectionSchema),
  missingSections: z.array(ProfessionalProfileSectionSchema),
  recommendations: z.array(
    z.object({
      section: ProfessionalProfileSectionSchema,
      message: z.string(),
    }),
  ),
});
export const PublicProfessionalProfileIdSchema = z.uuidv4();
export const PublishProfessionalProfileSchema = z.strictObject({
  consent: z.literal(true),
});
export const ProfessionalVisibilitySchema = z.discriminatedUnion("visibility", [
  z.object({
    visibility: z.literal("private"),
    publicId: z.null(),
    consentedAt: z.null(),
  }),
  z.object({
    visibility: z.literal("public"),
    publicId: PublicProfessionalProfileIdSchema,
    consentedAt: IsoDateTimeSchema,
  }),
]);

const profileFields = {
  name: z.string().nullable(),
  headline: z.string().nullable(),
  bio: z.string().nullable(),
  location: z.string().nullable(),
  portfolioUrl: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  availability: availability.nullable(),
  openToWork: z.boolean(),
  github: z
    .object({
      handle: z.string(),
      url: ProfessionalLinkSchema,
      isVerified: z.boolean(),
    })
    .nullable(),
};

export const PublicProfessionalProfileSchema = z.object({
  ...profileFields,
  skills: z.array(skill),
  education: z.array(education),
  experience: z.array(experience),
  featuredProjects: z.array(reportedProject),
});

export const ProfessionalProfileSchema = z.object({
  ...profileFields,
  imageUrl: ProfessionalLinkSchema.nullable(),
  skills: z.array(ProfessionalSkillSchema),
  education: z.array(ProfessionalEducationSchema),
  experience: z.array(ProfessionalExperienceSchema),
  featuredProjects: z.array(ProfessionalProjectSchema),
  visibility: ProfessionalVisibilitySchema,
  completeness: ProfessionalCompletenessSchema,
});
