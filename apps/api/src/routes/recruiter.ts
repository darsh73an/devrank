import { limits } from "../middleware/recruiterRateLimit";
import { recordOnFinish } from "../services/disclosures";
import { Router, type RequestHandler } from "express";
import {
  ApiSuccessResponseSchema,
  UpdateRecruiterPipelineSchema,
  ShortlistCandidateSchema,
  RecruiterPipelineEntrySchema,
  RecruiterDecisionSchema,
  RecruiterCalibrationSchema,
  PaginationQuerySchema,
  CompareCandidatesSchema,
  CandidateComparisonSchema,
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
import { compareCandidates } from "../services/recruiterComparison";
import { getRecruiterCalibration } from "../services/recruiterCalibration";
import {
  listPipeline,
  shortlistCandidate,
  updatePipeline,
} from "../services/recruiterPipeline";
import {
  evidenceCsvCells,
  evidenceCsvHeaders,
  serializeCsv,
} from "../services/recruiterCsv";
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
const comparisonResponse = ApiSuccessResponseSchema(CandidateComparisonSchema);
const calibrationResponse = ApiSuccessResponseSchema(
  RecruiterCalibrationSchema,
);
const entryResponse = ApiSuccessResponseSchema(RecruiterPipelineEntrySchema);
const pipelineResponse = ApiSuccessResponseSchema(
  RecruiterPipelineEntrySchema.array(),
);
const decisions = {
  interview: "interview",
  accept: "hired",
  reject: "rejected",
} as const;
const discoveryQuery = CandidateDiscoveryQuerySchema.strict();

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
    limits.mutation,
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
    limits.discovery,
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
    limits.discovery,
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
    limits.mutation,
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
    limits.mutation,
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
    limits.discovery,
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
    limits.csv,
    owned(async (profile, req, res) => {
      const query = discoveryQuery.parse(req.query);
      const { data, meta } = await discoverCandidates({
        recruiterProfileId: profile,
        userId: req.authUser!.id,
        query,
        exportCsv: true,
      });
      recordOnFinish(
        res,
        "disclosure.export_included",
        data.flatMap((item) =>
          item.blindReview ? [] : [item.candidateProfileId],
        ),
      );
      const rows = [
        [
          "candidateReference",
          "name",
          "role",
          "score",
          "experimentalReadiness",
          "scoringVersion",
          "ruleVersion",
          "ruleHash",
          "dataTrust",
          "skills",
          ...evidenceCsvHeaders,
        ],
        ...data.map((item) => [
          item.candidateProfileId,
          item.name,
          item.targetRole,
          item.overallScore,
          item.readiness,
          item.scoringRevision?.scoringVersion,
          item.scoringRevision?.scoringRuleVersion,
          item.scoringRevision?.scoringRuleHash,
          item.dataTrustScore,
          item.topSkills.join(", "),
          ...evidenceCsvCells(item),
        ]),
      ];
      res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Export-Truncated": String(meta.total > data.length),
      });
      res
        .attachment("candidates.csv")
        .type("text/csv")
        .send(serializeCsv(rows));
    }),
  );
  router.get(
    "/candidates/:id",
    ...guards,
    limits.discovery,
    owned(async (profile, req, res) => {
      const query = discoveryQuery
        .pick({ jobId: true, blindReview: true, includeExceptions: true })
        .parse(req.query);
      const { data } = await discoverCandidates({
        recruiterProfileId: profile,
        userId: req.authUser!.id,
        candidateId: IdSchema.parse(req.params.id),
        query: { ...query, page: 1, limit: 1 },
      });
      if (!data[0].blindReview && data[0].email)
        recordOnFinish(res, "disclosure.contact_sent", [
          data[0].candidateProfileId,
        ]);
      res.json(
        candidateResponse.parse({
          success: true,
          data: data[0],
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.post(
    "/compare",
    ...guards,
    limits.comparison,
    owned(async (profile, req, res) => {
      const data = await compareCandidates(
        profile,
        CompareCandidatesSchema.parse(req.body),
      );
      res.json(
        comparisonResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.post(
    "/jobs/:id/pipeline",
    ...guards,
    limits.mutation,
    owned(async (profile, req, res) => {
      const { data, created } = await shortlistCandidate(
        profile,
        req.authUser!.id,
        IdSchema.parse(req.params.id),
        ShortlistCandidateSchema.parse(req.body),
      );
      res.status(created ? 201 : 200).json(
        entryResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.patch(
    "/jobs/:id/pipeline/:candidateId",
    ...guards,
    limits.mutation,
    owned(async (profile, req, res) => {
      const data = await updatePipeline(
        profile,
        req.authUser!.id,
        IdSchema.parse(req.params.id),
        IdSchema.parse(req.params.candidateId),
        UpdateRecruiterPipelineSchema.parse(req.body),
      );
      res.json(
        entryResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    }),
  );
  router.post(
    "/candidates/:id/decision",
    ...guards,
    limits.mutation,
    owned(async (profile, req, res) => {
      const { jobId, decision, ...feedback } = RecruiterDecisionSchema.parse(
        req.body,
      );
      const data = await updatePipeline(
        profile,
        req.authUser!.id,
        jobId,
        IdSchema.parse(req.params.id),
        { ...feedback, stage: decisions[decision] },
        decision,
      );
      res.json(
        entryResponse.parse({ success: true, data, requestId: req.requestId }),
      );
    }),
  );
  router.get(
    "/jobs/:id/pipeline",
    ...guards,
    limits.discovery,
    owned(async (profile, req, res) => {
      const query = PaginationQuerySchema.extend({
        page: PaginationQuerySchema.shape.page.refine((page) => page <= 10_000),
        blindReview: CandidateDiscoveryQuerySchema.shape.blindReview,
      })
        .strict()
        .parse(req.query);
      const result = await listPipeline({
        recruiterProfileId: profile,
        actorUserId: req.authUser!.id,
        jobId: IdSchema.parse(req.params.id),
        ...query,
      });
      res.json(
        pipelineResponse.parse({
          success: true,
          ...result,
          requestId: req.requestId,
        }),
      );
    }),
  );
  router.get(
    "/jobs/:id/pipeline/export.csv",
    ...guards,
    limits.csv,
    owned(async (profile, req, res) => {
      const query = discoveryQuery.pick({ blindReview: true }).parse(req.query);
      const { data, meta } = await listPipeline({
        recruiterProfileId: profile,
        actorUserId: req.authUser!.id,
        jobId: IdSchema.parse(req.params.id),
        page: 1,
        limit: 500,
        exportCsv: true,
        ...query,
      });
      recordOnFinish(
        res,
        "disclosure.export_included",
        data.flatMap((item) =>
          item.blindReview ? [] : [item.candidateProfileId],
        ),
      );
      const rows = [
        [
          "candidateReference",
          "name",
          "stage",
          "recruiterRating",
          "hiredOutcome",
          "shortlistedAt",
          "updatedAt",
          ...evidenceCsvHeaders,
        ],
        ...data.map((item) => [
          item.candidateProfileId,
          item.name,
          item.stage,
          item.recruiterRating,
          item.hiredOutcome,
          item.createdAt,
          item.updatedAt,
          ...evidenceCsvCells("evidenceTrust" in item ? item : {}),
        ]),
      ];
      res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Export-Truncated": String(meta.total > data.length),
      });
      res.attachment("pipeline.csv").type("text/csv").send(serializeCsv(rows));
    }),
  );
  router.get(
    "/calibration",
    ...guards,
    limits.calibration,
    owned(async (profile, req, res) => {
      discoveryQuery.pick({}).parse(req.query);
      const data = await getRecruiterCalibration(profile);
      res.json(
        calibrationResponse.parse({
          success: true,
          data,
          requestId: req.requestId,
        }),
      );
    }),
  );
  return router;
}
