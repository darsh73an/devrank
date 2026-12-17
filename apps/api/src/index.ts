import express from "express";
import { isIP } from "node:net";
import { pool, prisma } from "./db";
import { requestId } from "./middleware/requestId";
import { errorHandler } from "./middleware/errorHandler";
import { closeRateLimiter } from "./middleware/recruiterRateLimit";
import { authRouter } from "./routes/auth";
import { createAccountSettingsRouter } from "./routes/accountSettings";
import { createNotificationsRouter } from "./routes/notifications";
import { webhooksRouter } from "./routes/webhooks";
import { candidateRouter } from "./routes/candidate";
import { adminRouter } from "./routes/admin";
import { createApplicantRouter } from "./routes/recruiterApplications";
import {
  createAssessmentReportsRouter,
  publicScorecardRouter,
} from "./routes/assessmentReports";
import { createRecruiterResumeRouter } from "./routes/candidateResumes";
import { createRecruiterRouter } from "./routes/recruiter";
import { publicProfessionalProfileRouter } from "./routes/professionalProfile";

import { createSupportRouter } from "./routes/support";
const app = express();
const port = Number(process.env.PORT ?? 4000);

app.disable("x-powered-by");
const trustedProxyAddresses = process.env.TRUSTED_PROXY_ADDRESSES?.split(",")
  .map((address) => address.trim())
  .filter(Boolean);
for (const address of trustedProxyAddresses ?? []) {
  const [ip, bits, extra] = address.split("/");
  const family = isIP(ip);
  if (
    !family ||
    extra !== undefined ||
    (bits !== undefined &&
      (!/^\d+$/.test(bits) ||
        Number(bits) < 1 ||
        Number(bits) > (family === 4 ? 32 : 128)))
  )
    throw new Error(
      "TRUSTED_PROXY_ADDRESSES requires explicit IP addresses or CIDRs",
    );
}
if (trustedProxyAddresses?.length)
  app.set("trust proxy", trustedProxyAddresses);
app.use(requestId);
app.use((_req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  next();
});
app.use(
  "/api/v1/webhooks",
  express.raw({ type: "application/json", inflate: false }),
  webhooksRouter,
);
app.use(
  express.json({
    verify: (req, _res, buffer) => {
      (req as typeof req & { rawBody?: string }).rawBody =
        buffer.toString("utf8");
    },
  }),
);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/account/settings", createAccountSettingsRouter());
app.use("/api/v1/notifications", createNotificationsRouter());
app.use("/api/v1/candidate", candidateRouter);
app.use("/api/v1/report", createAssessmentReportsRouter());
app.use("/api/v1/public/scorecards", publicScorecardRouter);
app.use("/api/v1/public/profiles", publicProfessionalProfileRouter);
app.use("/api/v1/recruiter", createRecruiterResumeRouter());
app.use("/api/v1/recruiter", createRecruiterRouter());
app.use("/api/v1/recruiter-applications", createApplicantRouter());
app.use("/api/v1/support", createSupportRouter());
app.use("/api/v1/admin/support", createSupportRouter(undefined, true));
app.use("/api/v1/admin", adminRouter);

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: "ready" });
  } catch {
    response.status(503).json({ status: "unready" });
  }
});

app.use(errorHandler);

if (require.main === module) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer between 1 and 65535");
  if (process.env.NODE_ENV === "production") {
    for (const key of [
      "REDIS_URL",
      "CLERK_SECRET_KEY",
      "CLERK_AUTHORIZED_PARTIES",
      "CLERK_WEBHOOK_SECRET",
    ]) {
      if (!process.env[key]?.trim())
        throw new Error(`${key} is required in production`);
    }
    for (const party of process.env.CLERK_AUTHORIZED_PARTIES!.split(",")) {
      const origin = URL.parse(party.trim());
      if (origin?.protocol !== "https:" || origin.origin !== party.trim())
        throw new Error("CLERK_AUTHORIZED_PARTIES requires HTTPS origins");
    }
  }
  pool.on("error", () => console.error("API database connection error."));
  const server = app.listen(port, () => {
    console.log(`DevRank API listening on port ${port}`);
  });
  function stop() {
    server.close(async (error) => {
      closeRateLimiter();
      try {
        await prisma.$disconnect();
        await pool.end();
      } catch {
        process.exitCode = 1;
      }
      if (error) process.exitCode = 1;
      if (process.exitCode) console.error("API shutdown failed");
    });
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

export { app };
