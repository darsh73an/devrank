import { deploymentIssues } from "@devrank/contracts";
import { pool, prisma } from "../db";
import { readinessReport } from "../services/readiness";

async function main() {
  try {
    const missing = deploymentIssues("api", process.env);
    if (missing.length) {
      console.error("Missing or invalid API settings", missing.join(", "));
      process.exitCode = 1;
      return;
    }
    const report = await readinessReport(prisma, {
      ...process.env,
      NODE_ENV: "production",
    });
    console.log(JSON.stringify(report));
    if (!report.ready) process.exitCode = 1;
  } catch {
    console.error("Readiness check unavailable.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}
void main();
