export const technicalSignals = [
  ["API development", "signals", "api_routes"],
  ["Database design", "signals", "database_schema"],
  ["Database migrations", "signals", "database_migrations"],
  ["Unit testing", "signals", "unit_tests"],
  ["Integration testing", "signals", "integration_tests"],
  ["Docker", "signals", "dockerfile"],
  ["CI/CD", "signals", "ci_cd"],
  ["Architecture", "signals", "architecture_layout"],
  ...["React", "Next.js", "Vue", "Angular"].map((skill) => [
    skill,
    "frontendFrameworks",
    skill,
  ]),
  ...["Express", "NestJS", "FastAPI", "Django", "Spring"].map((skill) => [
    skill,
    "backendFrameworks",
    skill,
  ]),
  ...["PostgreSQL", "MySQL", "SQLite", "MongoDB", "Prisma"].map((skill) => [
    skill,
    "databases",
    skill,
  ]),
] as const;

export const detectableSkills = technicalSignals.map(([label]) => label);
const aliases = new Map<string, string>([
  ["reactjs", "React"],
  ["react.js", "React"],
  ["nextjs", "Next.js"],
  ["next", "Next.js"],
  ["vue.js", "Vue"],
  ["vuejs", "Vue"],
  ["express.js", "Express"],
  ["expressjs", "Express"],
  ["nest.js", "NestJS"],
  ["postgres", "PostgreSQL"],
  ["pg", "PostgreSQL"],
  ["mongo", "MongoDB"],
  ["spring boot", "Spring"],
  ["ci cd", "CI/CD"],
]);
export function normalizeSkill(value: string) {
  const key = value.trim().toLowerCase();
  return (
    aliases.get(key) ??
    detectableSkills.find((label) => label.toLowerCase() === key) ??
    value.trim()
  );
}
export function preferenceExceptions(
  job: {
    experienceLevel?: string | null;
    acceptedReadiness: readonly string[];
  },
  person: { experienceLevel: string | null; readiness: string | null },
) {
  const reasons: string[] = [];
  if (job.experienceLevel && job.experienceLevel !== person.experienceLevel)
    reasons.push("experience");
  if (
    job.acceptedReadiness.length &&
    !job.acceptedReadiness.some((level) => level === person.readiness)
  )
    reasons.push("readiness");
  return reasons;
}
