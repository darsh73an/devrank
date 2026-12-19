import { limits } from "../middleware/recruiterRateLimit";
import { recordOnFinish } from "../services/disclosures";
import { Router, raw, type RequestHandler, type Response } from "express";
import {
  ApiSuccessResponseSchema,
  CandidateDiscoveryQuerySchema,
  IdSchema,
  ResumeStatusSchema,
  ResumeUploadSchema,
} from "@devrank/contracts";
import {
  requireAuth,
  requireOnboardingComplete,
  requireRole,
} from "../middleware/auth";
import {
  deleteCandidateResume,
  getCandidateResume,
  getCandidateResumeStatus,
  getRecruiterResume,
  resumeMaxBytes,
  uploadCandidateResume,
} from "../services/candidateResumes";
import { privateResponse } from "./assessmentReports";

const uploadResponse = ApiSuccessResponseSchema(ResumeUploadSchema);
const checkUpload: RequestHandler = (req, res, next) => {
  if (!req.is("application/pdf"))
    return next(
      Object.assign(new Error("Resume uploads require application/pdf"), {
        status: 415,
      }),
    );
  const filename = req.get("X-Resume-Filename") ?? "resume.pdf";
  if (
    req.get("Content-Disposition") ||
    !/^[a-z\d][a-z\d _.-]{0,119}\.pdf$/i.test(filename) ||
    filename.includes("..")
  )
    return next(
      Object.assign(new Error("Use a safe PDF filename in X-Resume-Filename"), {
        status: 400,
      }),
    );
  next();
};
const readUpload: RequestHandler = (req, res, next) => {
  raw({ type: "application/pdf", limit: resumeMaxBytes(), inflate: false })(
    req,
    res,
    next,
  );
};

function sendPdf(res: Response, content: Buffer) {
  res.set({
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "X-Content-Type-Options": "nosniff",
  });
  res.attachment("resume.pdf").type("application/pdf").send(content);
}

export const candidateResumeRouter = Router();
candidateResumeRouter.post(
  "/",
  checkUpload,
  limits.upload,
  readUpload,
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        throw Object.assign(new Error("PDF body is required"), { status: 400 });
      const data = await uploadCandidateResume(req.authUser!.id, req.body);
      res.status(201).json(
        uploadResponse.parse({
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
const statusResponse = ApiSuccessResponseSchema(ResumeStatusSchema);
candidateResumeRouter.get("/status", async (req, res, next) => {
  try {
    const data = await getCandidateResumeStatus(req.authUser!.id);
    res.json(
      statusResponse.parse({ success: true, data, requestId: req.requestId }),
    );
  } catch (error) {
    next(error);
  }
});

candidateResumeRouter.get("/", limits.resume, async (req, res, next) => {
  try {
    sendPdf(res, await getCandidateResume(req.authUser!.id));
  } catch (error) {
    next(error);
  }
});
candidateResumeRouter.delete("/", async (req, res, next) => {
  try {
    await deleteCandidateResume(req.authUser!.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export function createRecruiterResumeRouter(
  auth: RequestHandler = requireAuth,
) {
  const router = Router();
  router.get(
    "/candidates/:candidateProfileId/resume",
    privateResponse,
    auth,
    requireOnboardingComplete,
    requireRole("recruiter"),
    limits.resume,
    async (req, res, next) => {
      try {
        const id = IdSchema.safeParse(req.params.candidateProfileId).data;
        const query = CandidateDiscoveryQuerySchema.pick({
          jobId: true,
          blindReview: true,
        })
          .strict()
          .parse(req.query);
        if (!id || query.blindReview)
          throw Object.assign(new Error("Resume not found"), { status: 404 });
        const pdf = await getRecruiterResume(req.authUser!.id, id, query.jobId);
        recordOnFinish(res, "disclosure.resume_sent", [id]);
        sendPdf(res, pdf);
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
