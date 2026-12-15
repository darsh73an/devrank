import {
  ApiSuccessResponseSchema,
  ProfessionalEducationInputSchema,
  ProfessionalEducationSchema,
  ProfessionalExperienceInputSchema,
  ProfessionalExperienceSchema,
  ProfessionalProfileSchema,
  ProfessionalProjectInputSchema,
  ProfessionalProjectSchema,
  ProfessionalSkillInputSchema,
  ProfessionalSkillSchema,
  ProfessionalVisibilitySchema,
  PublicProfessionalProfileSchema,
} from "@devrank/contracts";

export const professionalProfilePath = "/api/v1/candidate/professional-profile";
export const candidateProfilePage = "/candidate/profile";
export const publicProfilePath = (id: string) => `/profiles/${id}`;

export const profileResponse = ApiSuccessResponseSchema(
  ProfessionalProfileSchema,
);
export const previewResponse = ApiSuccessResponseSchema(
  PublicProfessionalProfileSchema,
);
export const visibilityResponse = ApiSuccessResponseSchema(
  ProfessionalVisibilitySchema,
);

export type OwnerProfile = ReturnType<typeof ProfessionalProfileSchema.parse>;
export type PublicProfile = ReturnType<
  typeof PublicProfessionalProfileSchema.parse
>;

export const recordInputs = {
  skills: ProfessionalSkillInputSchema,
  education: ProfessionalEducationInputSchema,
  experience: ProfessionalExperienceInputSchema,
  "featured-projects": ProfessionalProjectInputSchema,
} as const;

export type RecordSection = keyof typeof recordInputs;

export const recordResponses = {
  skills: ApiSuccessResponseSchema(ProfessionalSkillSchema),
  education: ApiSuccessResponseSchema(ProfessionalEducationSchema),
  experience: ApiSuccessResponseSchema(ProfessionalExperienceSchema),
  "featured-projects": ApiSuccessResponseSchema(ProfessionalProjectSchema),
} as const;

export const availabilityLabels = {
  immediate: "Available immediately",
  within_one_month: "Available within one month",
  within_three_months: "Available within three months",
  flexible: "Flexible start date",
  unavailable: "Currently unavailable",
} satisfies Record<NonNullable<OwnerProfile["availability"]>, string>;

export const employmentLabels = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  freelance: "Freelance",
  internship: "Internship",
  apprenticeship: "Apprenticeship",
  volunteer: "Volunteer",
  other: "Other",
} satisfies Record<
  OwnerProfile["experience"][number]["employmentType"],
  string
>;
