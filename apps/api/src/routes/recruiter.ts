import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  CandidateDiscoveryQuerySchema,
  CreateJobPostingSchema,
  IdSchema,
  JobPostingQuerySchema,
  JobPostingSchema,
  RecruiterCandidateSchema,
  UpdateJobPostingSchema,
} from "@devrank/contracts";
import {
  requireAuth,
  requireOnboardingComplete,
  requireRole,
} from "../middleware/auth";
import { discoverCandidates } from "../services/recruiterDiscovery";
import {
  createJob,
  editJob,
  getJob,
  listJobs,
  recruiterProfileId,
} from "../services/recruiterJobs";
import { privateResponse } from "./assessmentReports";

const jobResponse = ApiSuccessResponseSchema(JobPostingSchema);
const jobsResponse = ApiSuccessResponseSchema(JobPostingSchema.array());
const candidateResponse = ApiSuccessResponseSchema(RecruiterCandidateSchema);
const candidatesResponse = ApiSuccessResponseSchema(
  RecruiterCandidateSchema.array(),
);
const discoveryQuery = CandidateDiscoveryQuerySchema.strict();

function csvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  const safe = /^(?:[\s\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]|[\t\r\n])/u.test(
    text,
  )
    ? "'" + text
    : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function createRecruiterRouter(auth: RequestHandler = requireAuth) {
  const router = Router();
  const guards = [
    privateResponse,
    auth,
    requireRole("recruiter"),
    requireOnboardingComplete,
  ];
  function owned(
    handler: (
      profileId: string,
      ...args: Parameters<RequestHandler>
    ) => Promise<void>,
  ): RequestHandler {
    return async (req, res, next) => {
      try {
        await handler(
          await recruiterProfileId(req.authUser!.id),
          req,
          res,
          next,
        );
      } catch (error) {
        next(error);
      }
    };
  }
  router.post(
    "/jobs",
    ...guards,
    owned(async (profile, req, res) => {
      const data = await createJob(
        profile,
        CreateJobPostingSchema.strict().parse(req.body),
      );
      res
        .status(201)
        .json(
          jobResponse.parse({ success: true, data, requestId: req.requestId }),
        );
    }),
  );
  router.get(
    "/jobs",
    ...guards,
    owned(async (profile, req, res) => {
      const result = await listJobs(
        profile,
        JobPostingQuerySchema.extend({
          page: JobPostingQuerySchema.shape.page.refine(
            (page) => page <= 10_000,
          ),
        })
          .strict()
          .parse(req.query),
      );
      res.json(
        jobsResponse.parse({
          success: true,
          ...result,
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.get(
    "/jobs/:id",
    ...guards,
    owned(async (profile, req, res) => {
      const data = await getJob(profile, IdSchema.parse(req.params.id));
      res.json(
        jobResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    }),
  );
  router.patch(
    "/jobs/:id",
    ...guards,
    owned(async (profile, req, res) => {
      const input = UpdateJobPostingSchema.strict()
        .refine((value) => Object.keys(value).length > 0)
        .parse(req.body);
      const data = await editJob(profile, IdSchema.parse(req.params.id), input);
      res.json(
        jobResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    }),
  );
  router.post(
    "/jobs/:id/close",
    ...guards,
    owned(async (profile, req, res) => {
      const data = await editJob(
        profile,
        IdSchema.parse(req.params.id),
        { status: "closed" },
        true,
      );
      res.json(
        jobResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    }),
  );
  router.get(
    "/candidates",
    ...guards,
    owned(async (profile, req, res) => {
      const query = discoveryQuery
        .extend({
          page: discoveryQuery.shape.page.refine((page) => page <= 10_000),
        })
        .parse(req.query);
      const result = await discoverCandidates({
        recruiterProfileId: profile,
        userId: req.authUser!.id,
        query,
      });
      res.json(
        candidatesResponse.parse({
          success: true,
          ...result,
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.get(
    "/candidates/export.csv",
    ...guards,
    owned(async (profile, req, res) => {
      const query = discoveryQuery.parse(req.query);
      const { data, meta } = await discoverCandidates({
        recruiterProfileId: profile,
        userId: req.authUser!.id,
        query,
        exportCsv: true,
      });
      const rows = [
        [
          "candidateReference",
          "name",
          "role",
          "score",
          "readiness",
          "dataTrust",
          "skills",
        ],
        ...data.map((item) => [
          item.candidateProfileId,
          item.name,
          item.targetRole,
          item.overallScore,
          item.readiness,
          item.dataTrustScore,
          item.topSkills.join(", "),
        ]),
      ];
      res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Export-Truncated": String(meta.total > data.length),
      });
      res
        .attachment("candidates.csv")
        .type("text/csv")
        .send(
          rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n",
        );
    }),
  );
  router.get(
    "/candidates/:id",
    ...guards,
    owned(async (profile, req, res) => {
      const query = discoveryQuery
        .pick({ jobId: true, blindReview: true })
        .parse(req.query);
      const { data } = await discoverCandidates({
        recruiterProfileId: profile,
        userId: req.authUser!.id,
        candidateId: IdSchema.parse(req.params.id),
        query: { ...query, page: 1, limit: 1 },
      });
      res.json(
        candidateResponse.parse({
          success: true,
          data: data[0],
          requestId: req.requestId,
        }),
      );
    }),
  );
  return router;
}
