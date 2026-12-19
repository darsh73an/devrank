export const sections = [
  {
    name: "Professional information",
    fields: ["fullName", "designation", "linkedin", "contact"],
  },
  {
    name: "Company information",
    fields: [
      "companyName",
      "website",
      "industry",
      "size",
      "location",
      "companyLinkedin",
    ],
  },
  {
    name: "Recruitment requirements",
    fields: ["roles", "levels", "requirements", "volume", "motivation"],
  },
] as const;
export const labels = {
  fullName: "Full name",
  designation: "Professional designation",
  linkedin: "LinkedIn profile URL",
  contact: "Professional contact number (optional)",
  companyName: "Company name",
  website: "Official company website",
  industry: "Industry",
  size: "Company size",
  location: "Company location",
  companyLinkedin: "Company LinkedIn page",
  roles: "Roles currently hiring for",
  levels: "Experience levels",
  requirements: "Expected hiring requirements",
  volume: "Approximate hires per year",
  motivation: "Why do you want to use DevRank?",
};
