import {
  CandidateOnboardingStepSchema,
  DeveloperRoleSchema,
  ManualPlatformStatsSchema,
  UpdateCandidateProfileSchema,
  type CandidateOnboardingStep,
  type Platform,
} from "@devrank/contracts";

export const steps = CandidateOnboardingStepSchema.options;
export const stepLabels = {
  role: "Target role",
  profile: "Candidate profile",
  platforms: "Linked accounts",
  verification: "Verify ownership",
  resume: "PDF resume",
  projects: "Live projects",
  consent: "Data permissions",
  evaluation: "Evaluation",
} satisfies Record<CandidateOnboardingStep, string>;

export function resumeStep(
  saved: CandidateOnboardingStep,
  hasRole: boolean,
  requested?: string,
): CandidateOnboardingStep {
  if (!hasRole) return "role";
  const selected = CandidateOnboardingStepSchema.safeParse(requested).data;
  if (selected && steps.indexOf(selected) <= steps.indexOf(saved))
    return selected;
  return saved;
}

export function nextSavedStep(
  saved: CandidateOnboardingStep,
  next: CandidateOnboardingStep,
) {
  return steps[Math.max(steps.indexOf(saved), steps.indexOf(next))];
}

const value = (form: FormData, name: string) =>
  String(form.get(name) ?? "").trim();

export function roleInput(form: FormData) {
  return DeveloperRoleSchema.safeParse(form.get("targetRole"));
}

export function profileInput(form: FormData) {
  return UpdateCandidateProfileSchema.safeParse({
    experienceLevel: value(form, "experienceLevel") || null,
    bio: value(form, "bio") || null,
    location: value(form, "location") || null,
    portfolioUrl: value(form, "portfolioUrl") || null,
  });
}

export function projectInput(form: FormData) {
  return UpdateCandidateProfileSchema.safeParse({
    deploymentUrls: value(form, "deploymentUrls")
      .split(/\r?\n/)
      .map((url) => url.trim())
      .filter(Boolean),
  });
}

export const hackerRankFields = {
  sqlBadge: "SQL badge",
  languageSkills: "Language skills",
  certifications: "Certifications",
};
export const manualFields = {
  ...hackerRankFields,
  problemsSolved: "Problems solved",
  easySolved: "Easy solved",
  mediumSolved: "Medium solved",
  hardSolved: "Hard solved",
  contestRating: "Contest rating",
  maxRating: "Highest rating",
  globalRank: "Global rank",
  contestsParticipated: "Contests entered",
  streakDays: "Streak (days)",
  codingScore: "Platform score",
} as const;

export function manualInput(form: FormData, platform: Platform) {
  // Check new LeetCode submissions only. Historical snapshots and partial breakdowns remain readable.
  const schema =
    platform === "leetcode"
      ? ManualPlatformStatsSchema.superRefine(
          ({ problemsSolved, easySolved, mediumSolved, hardSolved }, ctx) => {
            const subtotal =
              (easySolved ?? 0) + (mediumSolved ?? 0) + (hardSolved ?? 0);
            const complete =
              easySolved !== undefined &&
              mediumSolved !== undefined &&
              hardSolved !== undefined;
            if (
              subtotal > problemsSolved ||
              (complete && subtotal !== problemsSolved)
            ) {
              ctx.addIssue({
                code: "custom",
                path: ["problemsSolved"],
                message: `Difficulty counts add up to ${subtotal}. Check the total of ${problemsSolved} or leave unknown counts blank.`,
              });
            }
          },
        )
      : ManualPlatformStatsSchema;
  return schema.safeParse(
    Object.fromEntries(
      Object.keys(manualFields).map((name) => {
        const raw = value(form, name);
        if (Object.hasOwn(hackerRankFields, name))
          return [name, platform === "hackerrank" && raw ? raw : undefined];
        return [name, raw === "" ? undefined : Number(raw)];
      }),
    ),
  );
}

export function validateResume(
  file: FormDataEntryValue | null,
  maxBytes: number,
) {
  if (!(file instanceof File) || file.size === 0) return "Choose a PDF file.";
  if (
    !/\.pdf$/i.test(file.name) ||
    (file.type && file.type !== "application/pdf")
  )
    return "Upload a file in PDF format.";
  if (file.size > maxBytes)
    return `The PDF exceeds the ${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(maxBytes / 1024 ** 2)} MB upload limit.`;
  return null;
}
