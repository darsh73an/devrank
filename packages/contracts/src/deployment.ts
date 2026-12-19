const services = {
  web: [
    "API_URL",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "CLERK_SECRET_KEY",
    "CLERK_AUTHORIZED_PARTIES",
  ],
  api: [
    "DATABASE_URL",
    "REDIS_URL",
    "CLERK_SECRET_KEY",
    "CLERK_AUTHORIZED_PARTIES",
    "CLERK_WEBHOOK_SECRET",
  ],
  worker: ["DATABASE_URL", "REDIS_URL"],
} as const;

export function deploymentIssues(
  service: keyof typeof services,
  env: Record<string, string | undefined>,
) {
  return services[service].filter((key) => {
    const value = env[key]?.trim();
    if (!value) return true;
    switch (key) {
      case "CLERK_AUTHORIZED_PARTIES":
        return value.split(",").some((entry) => {
          const origin = URL.parse(entry.trim());
          return (
            origin?.protocol !== "https:" || origin.origin !== entry.trim()
          );
        });
      case "API_URL": {
        const url = URL.parse(value);
        return (
          !url ||
          !["http:", "https:"].includes(url.protocol) ||
          !!(url.username || url.password || url.search || url.hash) ||
          url.pathname !== "/"
        );
      }
      case "DATABASE_URL":
        return (
          !/^postgres(ql)?:$/.test(URL.parse(value)?.protocol ?? "") ||
          !URL.parse(value)?.hostname
        );
      case "REDIS_URL":
        return (
          !/^rediss?:$/.test(URL.parse(value)?.protocol ?? "") ||
          !URL.parse(value)?.hostname
        );
      default:
        return false;
    }
  });
}
export function requireDeployment(
  service: keyof typeof services,
  env: Record<string, string | undefined>,
) {
  if (env.NODE_ENV !== "production") return;
  const issues = deploymentIssues(service, env);
  if (issues.length)
    throw new Error(
      "Missing or invalid " + service + " settings: " + issues.join(", "),
    );
}
