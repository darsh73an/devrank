import { limits } from "../middleware/recruiterRateLimit";
import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  CandidateReportEvidenceSchema,
  CandidateReportQuerySchema,
  CandidateReportSchema,
  CreateScorecardShareSchema,
  PublicScorecardSchema,
  ScorecardShareSchema,
  ScorecardShareStatusSchema,
} from "@devrank/contracts";
import {
  requireAuth,
  requireOnboardingComplete,
  requireRole,
} from "../middleware/auth";
import {
  getAssessmentPdfData,
  getCandidateEvidence,
  getCandidateReport,
} from "../services/candidateReports";
import {
  getPublicScorecard,
  getScorecardShareStatus,
  publishScorecard,
  revokeScorecard,
} from "../services/scorecardShares";

import { createAssessmentPdf } from "../services/assessmentPdf";

const reportResponse = ApiSuccessResponseSchema(CandidateReportSchema);
const evidenceResponse = ApiSuccessResponseSchema(
  CandidateReportEvidenceSchema,
);
const shareResponse = ApiSuccessResponseSchema(ScorecardShareSchema);
const shareStatusResponse = ApiSuccessResponseSchema(
  ScorecardShareStatusSchema,
);
const scorecardResponse = ApiSuccessResponseSchema(PublicScorecardSchema);

export const privateResponse: RequestHandler = (_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
};

export function createAssessmentReportsRouter(
  auth: RequestHandler = requireAuth,
) {
  const router = Router();
  router.get(
    "/",
    privateResponse,
    auth,
    requireOnboardingComplete,
    requireRole("candidate"),
    limits.report,
    async (req, res, next) => {
      try {
        const data = await getCandidateReport(
          req.authUser!.id,
          CandidateReportQuerySchema.parse(req.query),
        );
        res.json(
          reportResponse.parse({
            success: true,
            data,
            requestId: req.requestId,
          }),
        );
      } catch (error) {
        next(error);
      }
    },
  );
  router.get(
    "/assessment.pdf",
    privateResponse,
    auth,
    requireOnboardingComplete,
    requireRole("candidate"),
    limits.pdf,
    async (req, res, next) => {
      try {
        const user = req.authUser!;
        const report = await getAssessmentPdfData(
          user.id,
          CandidateReportQuerySchema.parse(req.query),
        );
        const pdf = await createAssessmentPdf(report, user.name);
        res
          .set({
            "Content-Type": "application/pdf",
            "Content-Disposition":
              'attachment; filename="devrank-assessment.pdf"',
            "Content-Security-Policy": "sandbox; default-src 'none'",
            "X-Content-Type-Options": "nosniff",
          })
          .send(Buffer.from(pdf));
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}

export const candidateEvidence: RequestHandler = async (req, res, next) => {
  try {
    const data = await getCandidateEvidence(
      req.authUser!.id,
      CandidateReportQuerySchema.parse(req.query),
    );
    res.json(
      evidenceResponse.parse({ success: true, data, requestId: req.requestId }),
    );
  } catch (error) {
    next(error);
  }
};

export const candidateScorecardRouter = Router();
candidateScorecardRouter.get("/share", async (req, res, next) => {
  try {
    const data = await getScorecardShareStatus(req.authUser!.id);
    res.json(
      shareStatusResponse.parse({
        success: true,
        data,
        requestId: req.requestId,
      }),
    );
  } catch (error) {
    next(error);
  }
});
candidateScorecardRouter.post(
  "/share",
  limits.share,
  async (req, res, next) => {
    try {
      const data = await publishScorecard(
        req.authUser!.id,
        CreateScorecardShareSchema.parse(req.body ?? {}),
      );
      res.status(201).json(
        shareResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  },
);
candidateScorecardRouter.delete("/share", async (req, res, next) => {
  try {
    await revokeScorecard(req.authUser!.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export const publicScorecardRouter = Router();
publicScorecardRouter.use(privateResponse, (_req, res, next) => {
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  next();
});
publicScorecardRouter.get(
  ["/", "/:token"],
  limits.scorecard,
  async (req, res, next) => {
    try {
      const data = await getPublicScorecard(req.params.token);
      res.json(
        scorecardResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  },
);
// Express can reject malformed percent-encoding before entering the route.
publicScorecardRouter.use(((error, _req, _res, next) => {
  next(
    error instanceof URIError
      ? Object.assign(new Error("Scorecard not found"), { status: 404 })
      : error,
  );
}) satisfies import("express").ErrorRequestHandler);
