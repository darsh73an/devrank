import express from "express";
import { prisma } from "./db";
import { requestId } from "./middleware/requestId";
import { errorHandler } from "./middleware/errorHandler";
import { authRouter } from "./routes/auth";
import { webhooksRouter } from "./routes/webhooks";
import { candidateRouter } from "./routes/candidate";
import { adminRouter } from "./routes/admin";
import {
  createAssessmentReportsRouter,
  publicScorecardRouter,
} from "./routes/assessmentReports";
import { createRecruiterResumeRouter } from "./routes/candidateResumes";
import { createRecruiterRouter } from "./routes/recruiter";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(requestId);
app.use(
  express.json({
    verify: (req, _res, buffer) => {
      (req as typeof req & { rawBody?: string }).rawBody =
        buffer.toString("utf8");
    },
  }),
);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/candidate", candidateRouter);
app.use("/api/v1/report", createAssessmentReportsRouter());
app.use("/api/v1/public/scorecards", publicScorecardRouter);
app.use("/api/v1/recruiter", createRecruiterResumeRouter());
app.use("/api/v1/recruiter", createRecruiterRouter());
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
  app.listen(port, () => {
    console.log(`DevRank API listening on port ${port}`);
  });
}

export { app };
