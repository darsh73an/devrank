import {
  normalizeSkillName,
  UpdateProfessionalProfileSchema,
} from "@devrank/contracts";
import {
  availabilityLabels,
  employmentLabels,
  recordInputs,
  type OwnerProfile,
} from "../../../../lib/professional-profile";
import type { Field, Validation } from "./ProfileForm";

const text = (form: FormData, name: string) =>
  String(form.get(name) ?? "").trim();
const optional = (form: FormData, name: string) => text(form, name) || null;
const checked = (form: FormData, name: string) => form.has(name);

export const detailFields = (profile: OwnerProfile): Field[] => [
  {
    name: "headline",
    label: "Professional headline",
    value: profile.headline,
    maxLength: 120,
  },
  {
    name: "location",
    label: "Location",
    value: profile.location,
    maxLength: 120,
  },
  {
    name: "availability",
    label: "Employment availability",
    value: profile.availability,
    options: [
      ["", "Select availability"],
      ...Object.entries(availabilityLabels),
    ],
  },
  {
    name: "openToWork",
    label: "Open to work",
    type: "checkbox",
    value: profile.openToWork,
  },
];
export const aboutFields = (profile: OwnerProfile): Field[] => [
  {
    name: "bio",
    label: "Biography",
    type: "textarea",
    value: profile.bio,
    maxLength: 1000,
  },
];
export const linkFields = (profile: OwnerProfile): Field[] => [
  {
    name: "linkedinUrl",
    label: "LinkedIn profile URL",
    type: "url",
    value: profile.linkedinUrl,
    maxLength: 2048,
    hint: "Use your HTTPS linkedin.com/in/ profile URL.",
  },
  {
    name: "portfolioUrl",
    label: "Portfolio URL",
    type: "url",
    value: profile.portfolioUrl,
    maxLength: 2048,
  },
];

export const validateAbout = (form: FormData) =>
  UpdateProfessionalProfileSchema.safeParse({ bio: optional(form, "bio") });
export const validateLinks = (form: FormData, profile: OwnerProfile) =>
  UpdateProfessionalProfileSchema.safeParse({
    ...(optional(form, "linkedinUrl") !== profile.linkedinUrl && {
      linkedinUrl: optional(form, "linkedinUrl"),
    }),
    ...(optional(form, "portfolioUrl") !== profile.portfolioUrl && {
      portfolioUrl: optional(form, "portfolioUrl"),
    }),
  });

export const validateDetails = (form: FormData, profile: OwnerProfile) => {
  const fields = {
    headline: optional(form, "headline"),
    location: optional(form, "location"),
    availability: optional(form, "availability"),
    openToWork: checked(form, "openToWork"),
  };
  return UpdateProfessionalProfileSchema.safeParse(
    Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) => profile[key as keyof typeof fields] !== value,
      ),
    ),
  );
};

export const skillFields = (
  record?: OwnerProfile["skills"][number],
): Field[] => [
  {
    name: "name",
    label: "Skill name",
    value: record?.name,
    maxLength: 80,
    required: true,
  },
];

export function validateSkill(
  form: FormData,
  skills: OwnerProfile["skills"],
  id?: string,
): Validation {
  const parsed = recordInputs.skills.safeParse({ name: text(form, "name") });
  if (!parsed.success) return parsed;
  const name = normalizeSkillName(parsed.data.name);
  if (
    skills.some(
      (skill) => skill.id !== id && normalizeSkillName(skill.name) === name,
    )
  ) {
    return {
      success: false,
      error: {
        issues: [
          { path: ["name"], message: "That skill is already on your profile." },
        ],
      },
    };
  }
  return parsed;
}

type DatedRecord = { startDate: string | null; endDate: string | null };
function dateFields(
  record?: DatedRecord,
  current?: { name: string; label: string; value?: boolean },
): Field[] {
  return [
    {
      name: "startDate",
      label: "Start date",
      type: "date",
      value: record?.startDate,
      required: !!current,
    },
    {
      name: "endDate",
      label: "End date",
      type: "date",
      value: record?.endDate,
      disabledBy: current?.name,
    },
    ...(current ? [{ ...current, type: "checkbox" as const }] : []),
  ];
}

export const educationFields = (
  record?: OwnerProfile["education"][number],
): Field[] => [
  {
    name: "institution",
    label: "Institution",
    value: record?.institution,
    maxLength: 160,
    required: true,
  },
  {
    name: "degree",
    label: "Degree or qualification",
    value: record?.degree,
    maxLength: 120,
    required: true,
  },
  {
    name: "fieldOfStudy",
    label: "Field of study",
    value: record?.fieldOfStudy,
    maxLength: 120,
    required: true,
  },
  ...dateFields(record, {
    name: "currentlyStudying",
    label: "Currently studying",
    value: record?.currentlyStudying,
  }),
  {
    name: "description",
    label: "Description",
    type: "textarea",
    value: record?.description,
    maxLength: 1000,
  },
];

export const validateEducation = (form: FormData) =>
  recordInputs.education.safeParse({
    institution: text(form, "institution"),
    degree: text(form, "degree"),
    fieldOfStudy: text(form, "fieldOfStudy"),
    startDate: text(form, "startDate"),
    endDate: optional(form, "endDate"),
    currentlyStudying: checked(form, "currentlyStudying"),
    description: optional(form, "description"),
  });

export const experienceFields = (
  record?: OwnerProfile["experience"][number],
  internship?: boolean,
): Field[] => [
  {
    name: "company",
    label: "Company",
    value: record?.company,
    maxLength: 160,
    required: true,
  },
  {
    name: "position",
    label: "Position",
    value: record?.position,
    maxLength: 120,
    required: true,
  },
  {
    name: "employmentType",
    label: "Employment type",
    value: record?.employmentType ?? (internship ? "internship" : "full_time"),
    options: Object.entries(employmentLabels),
    required: true,
  },
  ...dateFields(record, {
    name: "currentlyWorking",
    label: "Currently working here",
    value: record?.currentlyWorking,
  }),
  {
    name: "description",
    label: "Description",
    type: "textarea",
    value: record?.description,
    maxLength: 1000,
  },
];

export const validateExperience = (form: FormData) =>
  recordInputs.experience.safeParse({
    company: text(form, "company"),
    position: text(form, "position"),
    employmentType: text(form, "employmentType"),
    startDate: text(form, "startDate"),
    endDate: optional(form, "endDate"),
    currentlyWorking: checked(form, "currentlyWorking"),
    description: optional(form, "description"),
  });

export const projectFields = (
  record: OwnerProfile["featuredProjects"][number] | undefined,
  nextOrder: number,
): Field[] => [
  {
    name: "name",
    label: "Project name",
    value: record?.name,
    maxLength: 120,
    required: true,
  },
  {
    name: "technologies",
    label: "Technologies",
    value: record?.technologies.join("\n"),
    type: "textarea",
    hint: "Enter up to 15 technologies, one per line.",
  },
  {
    name: "description",
    label: "Description",
    type: "textarea",
    value: record?.description,
    maxLength: 500,
    required: true,
  },
  {
    name: "repositoryUrl",
    label: "Repository URL",
    value: record?.repositoryUrl,
    type: "url",
    maxLength: 2048,
  },
  {
    name: "demoUrl",
    label: "Live demo URL",
    value: record?.demoUrl,
    type: "url",
    maxLength: 2048,
  },
  ...dateFields(record),
  {
    name: "displayOrder",
    label: "Display order",
    type: "number",
    value: record?.displayOrder ?? nextOrder,
    hint: "Projects with lower numbers appear first (0–999).",
    required: true,
  },
];

export const validateProject = (form: FormData) =>
  recordInputs["featured-projects"].safeParse({
    name: text(form, "name"),
    technologies: text(form, "technologies")
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean),
    description: text(form, "description"),
    repositoryUrl: optional(form, "repositoryUrl"),
    demoUrl: optional(form, "demoUrl"),
    startDate: optional(form, "startDate"),
    endDate: optional(form, "endDate"),
    displayOrder:
      optional(form, "displayOrder") === null
        ? NaN
        : Number(text(form, "displayOrder")),
  });
