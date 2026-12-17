import { assessmentEligibility } from "./assessmentEligibility";
import {
  PipelineStageSchema,
  RecruiterDecisionKindSchema,
  RecruiterPipelineEntrySchema,
  type PipelineStage,
  type ShortlistCandidateSchema,
  type UpdateRecruiterPipelineSchema,
} from "@devrank/contracts";
import { z } from "zod";
import { prisma } from "../db";
import {
  Prisma,
  type JobPosting,
  type PipelineEntry,
} from "../generated/prisma/client";
import { candidateConsentGranted } from "./candidateConsents";
import { lockCandidateProfileForSharing } from "./candidateProfiles";
import {
  assessmentEvidenceScoreSelect,
  findReportScore,
  loadAssessmentEvidence,
} from "./candidateReports";
import { candidateReference, currentGrant } from "./recruiterDiscovery";
import { stageNotification } from "./notifications";
import { jobNotFound, lockOwnedJob } from "./recruiterJobs";

const candidateNotFound = () =>
  Object.assign(new Error("Candidate not found"), { status: 404 });
const conflict = (message: string) =>
  Object.assign(new Error(message), { status: 409 });
const historyAction = "recruiter.pipeline_stage_changed";
const historySchema = z.object({
  from: PipelineStageSchema.nullable(),
  to: PipelineStageSchema,
  decision: RecruiterDecisionKindSchema.nullish(),
});

const nextStages: Record<PipelineStage, readonly PipelineStage[]> = {
  shortlisted: ["screening", "rejected"],
  screening: ["interview", "rejected"],
  interview: ["offer", "rejected"],
  offer: ["hired", "rejected"],
  hired: [],
  rejected: [],
};

const requiresOutreach = (stage: PipelineStage) =>
  stage === "interview" || stage === "offer";

interface CandidateRow {
  id: string;
  reference: string;
  name: string | null;
  canOutreach: boolean;
}

function candidateProjection(jobId: string, blind: boolean) {
  return Prisma.sql`profile.id, ${candidateReference(jobId, blind)} AS reference,
    ${blind ? Prisma.sql`NULL::text` : Prisma.sql`owner.name`} AS name,
    ${blind ? Prisma.sql`false` : currentGrant("recruiter_outreach")} AS "canOutreach"`;
}

async function resolveCandidate(
  tx: Prisma.TransactionClient,
  job: JobPosting,
  reference: string,
  blind: boolean,
) {
  const [candidate] = await tx.$queryRaw<CandidateRow[]>`
    SELECT ${candidateProjection(job.id, blind)}
    FROM "CandidateProfile" profile
    JOIN "User" owner ON owner.id = profile."userId"
    JOIN "RecruiterProfile" viewer ON viewer.id = ${job.recruiterProfileId}
    WHERE owner.role = 'candidate' AND profile."targetRole" = CAST(${job.targetRole} AS "DeveloperRole")
      AND ${candidateReference(job.id, blind)} = ${reference}
  `;
  if (!candidate || !(await lockCandidateProfileForSharing(tx, candidate.id)))
    throw candidateNotFound();
  const eligible = await tx.candidateProfile.findFirst({
    where: {
      id: candidate.id,
      targetRole: job.targetRole,
      user: { role: "candidate" },
    },
    select: { id: true },
  });
  if (
    !eligible ||
    !(await candidateConsentGranted(tx, candidate.id, "recruiter_discovery"))
  )
    throw candidateNotFound();
  return {
    ...candidate,
    canOutreach:
      !blind &&
      (await candidateConsentGranted(tx, candidate.id, "recruiter_outreach")),
  };
}

function project(
  entry: PipelineEntry,
  candidate: CandidateRow,
  blindReview: boolean,
) {
  return {
    id: blindReview ? candidate.reference : entry.id,
    jobPostingId: entry.jobPostingId,
    candidateProfileId: candidate.reference,
    name: candidate.name,
    blindReview,
    stage: entry.stage,
    notes: blindReview ? null : entry.notes,
    interviewFeedback: blindReview ? null : entry.interviewFeedback,
    recruiterRating: entry.recruiterRating,
    hiredOutcome: entry.hiredOutcome,
    updatedByUserId: blindReview ? null : entry.updatedByUserId,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

async function presentEntries(
  tx: Prisma.TransactionClient,
  entries: (PipelineEntry & { candidate: CandidateRow })[],
  blind: boolean,
  canUpdate = true,
) {
  const events = await tx.auditLog.findMany({
    where: {
      entityType: "PipelineEntry",
      action: historyAction,
      entityId: { in: entries.map(({ id }) => id) },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { entityId: true, createdAt: true, metadata: true },
  });
  const history = new Map<
    string,
    (z.infer<typeof historySchema> & { at: string })[]
  >();
  for (const event of events) {
    const transition = historySchema.safeParse(event.metadata).data;
    if (!transition) continue;
    const stages = history.get(event.entityId) ?? [];
    stages.push({ ...transition, at: event.createdAt.toISOString() });
    history.set(event.entityId, stages);
  }
  return entries.map((entry) => {
    const stages = history.get(entry.id) ?? [];
    return RecruiterPipelineEntrySchema.parse({
      ...project(entry, entry.candidate, blind),
      history: stages,
      availableStages: canUpdate
        ? nextStages[entry.stage].filter(
            (stage) => !requiresOutreach(stage) || entry.candidate.canOutreach,
          )
        : [],
      canEditInterviewFeedback:
        canUpdate &&
        !blind &&
        (entry.stage === "interview" ||
          stages.some(({ to }) => to === "interview")),
    });
  });
}

function auditStage(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  entry: PipelineEntry,
  from: PipelineStage | null,
  decision?: string,
) {
  return tx.auditLog.create({
    data: {
      actorUserId,
      action: historyAction,
      entityType: "PipelineEntry",
      entityId: entry.id,
      createdAt: entry.updatedAt,
      metadata: {
        from,
        to: entry.stage,
        jobId: entry.jobPostingId,
        decision: decision ?? null,
      },
    },
  });
}

async function withOpenPipeline<T>(
  recruiterProfileId: string,
  jobId: string,
  reference: string,
  blindReview: boolean | undefined,
  operation: (
    tx: Prisma.TransactionClient,
    job: JobPosting,
    candidate: CandidateRow,
    blind: boolean,
    existing: PipelineEntry | null,
  ) => Promise<T>,
) {
  return prisma.$transaction(async (tx) => {
    const job = await lockOwnedJob(tx, recruiterProfileId, jobId);
    if (job.status !== "open")
      throw conflict("Pipeline updates require an open job");
    const blind = job.blindReview || !!blindReview;
    const candidate = await resolveCandidate(tx, job, reference, blind);
    const existing = await tx.pipelineEntry.findUnique({
      where: {
        jobPostingId_candidateProfileId: {
          jobPostingId: job.id,
          candidateProfileId: candidate.id,
        },
      },
    });
    return operation(tx, job, candidate, blind, existing);
  });
}

function requireNamedText(
  blind: boolean,
  ...fields: (string | null | undefined)[]
) {
  if (blind && fields.some((value) => value !== undefined))
    throw Object.assign(new Error("Private text requires a named review"), {
      status: 403,
    });
}

export function shortlistCandidate(
  recruiterProfileId: string,
  actorUserId: string,
  jobId: string,
  input: z.infer<typeof ShortlistCandidateSchema>,
) {
  return withOpenPipeline(
    recruiterProfileId,
    jobId,
    input.candidateProfileId,
    input.blindReview,
    async (tx, job, candidate, blind, existing) => {
      requireNamedText(blind, input.notes);
      const score = existing
        ? null
        : await findReportScore(tx, candidate.id, { role: job.targetRole });
      const entry =
        existing ??
        (await tx.pipelineEntry.create({
          data: {
            jobPostingId: job.id,
            candidateProfileId: candidate.id,
            updatedByUserId: actorUserId,
            candidateScoreId: score?.id,
            notes: input.notes,
          },
        }));
      if (!existing) await auditStage(tx, actorUserId, entry, null);
      const [data] = await presentEntries(tx, [{ ...entry, candidate }], blind);
      return { data, created: !existing };
    },
  );
}

export function updatePipeline(
  recruiterProfileId: string,
  actorUserId: string,
  jobId: string,
  reference: string,
  input: z.infer<typeof UpdateRecruiterPipelineSchema>,
  decision?: string,
) {
  return withOpenPipeline(
    recruiterProfileId,
    jobId,
    reference,
    input.blindReview,
    async (tx, job, candidate, blind, existing) => {
      if (!existing) throw candidateNotFound();
      requireNamedText(blind, input.notes, input.interviewFeedback);

      const stage = input.stage ?? existing.stage;
      const moved = stage !== existing.stage;
      const notesChanged =
        input.notes !== undefined && input.notes !== existing.notes;
      const feedbackChanged =
        input.interviewFeedback !== undefined &&
        input.interviewFeedback !== existing.interviewFeedback;
      const ratingChanged =
        input.recruiterRating !== undefined &&
        input.recruiterRating !== existing.recruiterRating;
      if (!moved && !notesChanged && !feedbackChanged && !ratingChanged) {
        const [data] = await presentEntries(
          tx,
          [{ ...existing, candidate }],
          blind,
        );
        return data;
      }
      if (input.expectedStage && input.expectedStage !== existing.stage)
        throw conflict("Pipeline stage changed");
      if (moved && !nextStages[existing.stage].includes(stage))
        throw conflict("Invalid pipeline stage transition");
      if (
        feedbackChanged &&
        stage !== "interview" &&
        existing.stage !== "interview"
      ) {
        const interviewed = await tx.auditLog.count({
          where: {
            entityType: "PipelineEntry",
            entityId: existing.id,
            action: historyAction,
            metadata: { path: ["to"], equals: "interview" },
          },
        });
        if (!interviewed)
          throw conflict("Interview feedback requires an interview stage");
      }
      if (moved && requiresOutreach(stage) && !candidate.canOutreach)
        throw Object.assign(
          new Error("A named review and outreach consent are required"),
          { status: 403, code: "CONSENT_REQUIRED" },
        );

      const entry = await tx.pipelineEntry.update({
        where: { id: existing.id },
        data: {
          stage,
          notes: input.notes,
          interviewFeedback: input.interviewFeedback,
          recruiterRating: input.recruiterRating,
          hiredOutcome:
            stage === "hired" ? true : stage === "rejected" ? false : null,
          updatedByUserId: actorUserId,
        },
      });
      if (moved) {
        const event = await auditStage(
          tx,
          actorUserId,
          entry,
          existing.stage,
          decision,
        );
        await stageNotification(
          tx,
          "pipelineUpdated",
          event.id,
          { userId: actorUserId },
          job.id,
        );
      }
      if (notesChanged || feedbackChanged || ratingChanged)
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "recruiter.pipeline_feedback_updated",
            entityType: "PipelineEntry",
            entityId: entry.id,
            metadata: {
              jobId: job.id,
              notesChanged,
              feedbackChanged,
              ratingChanged,
            },
          },
        });
      const [data] = await presentEntries(tx, [{ ...entry, candidate }], blind);
      return data;
    },
  );
}

export function listPipeline(options: {
  recruiterProfileId: string;
  actorUserId: string;
  jobId: string;
  blindReview?: boolean;
  page: number;
  limit: number;
  exportCsv?: boolean;
}) {
  const { recruiterProfileId, actorUserId, jobId, page, limit, exportCsv } =
    options;
  return prisma.$transaction(
    async (tx) => {
      const job = await tx.jobPosting.findUnique({
        where: { id: jobId, recruiterProfileId },
      });
      if (!job) throw jobNotFound();
      const blind = job.blindReview || !!options.blindReview;
      const [{ total, items }] = await tx.$queryRaw<
        { total: number; items: (CandidateRow & { entryId: string })[] }[]
      >`
      WITH eligible AS (
        SELECT ${candidateProjection(jobId, blind)}, entry.id AS "entryId", entry."createdAt"
        FROM "PipelineEntry" entry
        JOIN "CandidateProfile" profile ON profile.id = entry."candidateProfileId"
        JOIN "User" owner ON owner.id = profile."userId"
        JOIN "RecruiterProfile" viewer ON viewer.id = ${recruiterProfileId}
        WHERE entry."jobPostingId" = ${jobId} AND owner.role = 'candidate'
          AND profile."targetRole" = CAST(${job.targetRole} AS "DeveloperRole")
          AND ${currentGrant("recruiter_discovery")}
      )
      SELECT (SELECT count(*)::int FROM eligible) AS total,
        COALESCE((SELECT jsonb_agg(selected ORDER BY selected."createdAt" DESC, selected."entryId" DESC)
          FROM (SELECT * FROM eligible ORDER BY "createdAt" DESC, "entryId" DESC
            LIMIT ${limit} OFFSET ${(page - 1) * limit}) selected), '[]'::jsonb) AS items
    `;
      const entries = await tx.pipelineEntry.findMany({
        where: {
          jobPostingId: jobId,
          id: { in: items.map(({ entryId }) => entryId) },
        },
      });
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      if (exportCsv) {
        const scoreIds = entries.flatMap(({ candidateScoreId }) =>
          candidateScoreId ? [candidateScoreId] : [],
        );
        const scores = scoreIds.length
          ? await tx.candidateScore.findMany({
              where: { id: { in: scoreIds }, role: job.targetRole },
              select: {
                ...assessmentEvidenceScoreSelect,
                collectionRun: { select: { candidateProfileId: true } },
              },
            })
          : [];
        const scopedScores = scores.filter(
          (score) =>
            score.collectionRun.candidateProfileId === score.candidateProfileId,
        );
        const ownersByScore = new Map(
          scopedScores.map(({ id, candidateProfileId }) => [
            id,
            candidateProfileId,
          ]),
        );
        const eligibility = await assessmentEligibility(
          tx,
          scopedScores.map(({ id }) => id),
          "recruiter_discovery",
        );
        const evidence = await loadAssessmentEvidence(
          tx,
          scopedScores.filter(({ id }) => eligibility.get(id) === null),
        );
        const emptyEvidence = evidence.empty().evidence;
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "recruiter.pipeline_exported",
            entityType: "JobPosting",
            entityId: jobId,
            metadata: {
              blindReview: blind,
              exported: items.length,
              truncated: total > items.length,
            },
          },
        });
        return {
          data: items.map((candidate) => {
            const entry = byId.get(candidate.entryId)!;
            const report =
              entry.candidateScoreId &&
              evidence.byScore.get(entry.candidateScoreId)?.evidence;
            const assessment =
              report &&
              entry.candidateScoreId &&
              ownersByScore.get(entry.candidateScoreId) === candidate.id
                ? report
                : emptyEvidence;
            return {
              ...project(entry, candidate, blind),
              history: [],
              assessmentWithheldReason: entry.candidateScoreId
                ? eligibility.get(entry.candidateScoreId)
                : null,
              verifiedPlatforms: assessment.verifiedOwnershipPlatforms,
              evidenceTrust: assessment.evidenceTrust,
            };
          }),
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
      }
      const data = await presentEntries(
        tx,
        items.map((candidate) => ({
          ...byId.get(candidate.entryId)!,
          candidate,
        })),
        blind,
        job.status === "open",
      );
      return {
        data,
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
