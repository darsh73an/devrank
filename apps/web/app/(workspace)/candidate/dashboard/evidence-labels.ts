import type { Report } from "./data";

const evidenceSignalLabels: Record<string, string> = {
  api_routes: "API routes",
  database_schema: "Database schema",
  database_migrations: "Database migrations",
  unit_tests: "Unit tests",
  integration_tests: "Integration tests",
  ci_cd: "CI/CD",
  dockerfile: "Docker",
  compose: "Compose",
  architecture_layout: "Project architecture",
  architecture_docs: "Architecture documentation",
  frontend_framework: "Frontend framework",
  backend_framework: "Backend framework",
  database_dependency: "Database dependency",
  linting: "Linting",
  type_checking: "Type checking",
  monorepo: "Monorepo structure",
  readme: "README",
};

export function evidenceSignalLabel(signal: string) {
  return Object.hasOwn(evidenceSignalLabels, signal)
    ? evidenceSignalLabels[signal]
    : undefined;
}

export function observedSkills(evidence: Report["evidence"]) {
  return [
    ...new Set(
      evidence.repositoryEvidences.flatMap(({ provenance }) =>
        provenance?.commitSha
          ? provenance.files.flatMap(
              ({ signal }) => evidenceSignalLabel(signal) ?? [],
            )
          : [],
      ),
    ),
  ].sort();
}
