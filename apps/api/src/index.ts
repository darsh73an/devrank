import express from "express";
import { pool, prisma } from "./db";
import { requestId } from "./middleware/requestId";
import { errorHandler } from "./middleware/errorHandler";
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
app.use("/api/v1/webhooks", webhooksRouter);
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
  const server = app.listen(port, () => {
    console.log(`DevRank API listening on port ${port}`);
  });
  function stop() {
    server.close(async (error) => {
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
