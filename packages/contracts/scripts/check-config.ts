import { deploymentIssues } from "../src/deployment";

// Run separately under each service's injected production environment.
const service = process.argv[2];
if (service !== "web" && service !== "api" && service !== "worker") {
  console.error("Choose web, api or worker.");
  process.exitCode = 1;
} else {
  const issues: string[] = deploymentIssues(service, process.env);
  if (process.env.NODE_ENV !== "production") issues.push("NODE_ENV");
  if (issues.length) {
    console.error("Missing or invalid settings", issues.join(", "));
    process.exitCode = 1;
  } else
    console.log(
      service + " configuration present. External connections untested.",
    );
}
