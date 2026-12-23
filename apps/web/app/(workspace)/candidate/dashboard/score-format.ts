import type { DeveloperRole } from "@devrank/contracts";

export const dashboardPath = "/candidate/dashboard";
export const dashboardUrl = (role?: DeveloperRole, scoreId?: string) => {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (scoreId) params.set("scoreId", scoreId);
  const query = params.toString();
  return query ? `${dashboardPath}?${query}` : dashboardPath;
};

export const muted = "text-foreground-muted";
export const linkStyle =
  "font-medium text-accent underline underline-offset-4 hover:text-accent-hover";
export const scoreText = (value: number) =>
  value.toLocaleString("en", { maximumFractionDigits: 2 });
export const percent = (ratio: number) => `${scoreText(ratio * 100)}%`;
export const signed = (value: number) =>
  value > 0 ? `+${scoreText(value)}` : scoreText(value);
export const reportDate = (value: string) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value)) + " UTC";

export function githubFile(
  repository: string,
  commit: string | null,
  file?: string,
  gitlab = false,
) {
  if (
    !commit ||
    !/^[\da-f]{40}$/i.test(commit) ||
    !/^[a-z\d_][a-z\d_.-]*\/[a-z\d_.-]+$/i.test(repository) ||
    /\/\.{1,2}$/.test(repository)
  )
    return undefined;
  const root = gitlab
    ? `https://gitlab.com/${repository}/-`
    : `https://github.com/${repository}`;
  if (file === undefined) return `${root}/commit/${commit}`;
  const segments = file.split("/");
  if (
    segments.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        /[\\\u0000-\u001f\u007f]/.test(part),
    )
  )
    return undefined;
  try {
    return `${root}/blob/${commit}/${segments.map(encodeURIComponent).join("/")}`;
  } catch {
    return undefined;
  }
}
