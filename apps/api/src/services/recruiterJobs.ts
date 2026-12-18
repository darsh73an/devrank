import {
  JobPostingSchema,
  normalizeSkill,
  type CreateJobPosting,
  type JobPostingQuery,
  type UpdateJobPosting,
} from "@devrank/contracts";
import { prisma } from "../db";
import { Prisma, type JobPosting } from "../generated/prisma/client";

export const jobNotFound = () =>
  Object.assign(new Error("Job posting not found"), { status: 404 });
const serialize = (row: JobPosting) =>
  JobPostingSchema.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });

export async function recruiterProfileId(userId: string) {
  const profile = await prisma.recruiterProfile.findFirst({
    where: { userId, user: { role: "recruiter" } },
    select: { id: true },
  });
  if (!profile)
    throw Object.assign(new Error("Recruiter profile not found"), {
      status: 403,
    });
  return profile.id;
}

export async function createJob(
  recruiterProfileId: string,
  input: CreateJobPosting,
) {
  return serialize(
    await prisma.jobPosting.create({
      data: {
        ...input,
        requiredSkills: [...new Set(input.requiredSkills.map(normalizeSkill))],
        recruiterProfileId,
      },
    }),
  );
}

export async function getJob(recruiterProfileId: string, id: string) {
  const row = await prisma.jobPosting.findUnique({
    where: { id, recruiterProfileId },
  });
  if (!row) throw jobNotFound();
  return serialize(row);
}

export async function listJobs(
  recruiterProfileId: string,
  query: JobPostingQuery,
) {
  const { search, status, targetRole, experienceLevel, isRemote, page, limit } =
    query;
  const where: Prisma.JobPostingWhereInput = {
    recruiterProfileId,
    status,
    targetRole,
    experienceLevel,
    isRemote,
    OR: search
      ? [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ]
      : undefined,
  };
  const [rows, total] = await prisma.$transaction(
    [
      prisma.jobPosting.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.jobPosting.count({ where }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  return {
    data: rows.map(serialize),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function lockOwnedJob(
  tx: Prisma.TransactionClient,
  recruiterProfileId: string,
  id: string,
) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "JobPosting"
    WHERE id = ${id} AND "recruiterProfileId" = ${recruiterProfileId}
    FOR UPDATE
  `;
  if (!row) throw jobNotFound();
  return tx.jobPosting.findUniqueOrThrow({ where: { id } });
}

export async function editJob(
  recruiterProfileId: string,
  id: string,
  input: UpdateJobPosting,
  closing = false,
) {
  return prisma.$transaction(async (tx) => {
    const job = await lockOwnedJob(tx, recruiterProfileId, id);
    if (job.status === "closed") {
      if (closing) return serialize(job);
      throw Object.assign(new Error("Closed jobs cannot be edited"), {
        status: 409,
      });
    }
    if (
      input.targetRole &&
      input.targetRole !== job.targetRole &&
      (await tx.pipelineEntry.count({ where: { jobPostingId: id } }))
    )
      throw Object.assign(
        new Error("Jobs with pipeline entries keep their original role"),
        { status: 409 },
      );
    return serialize(
      await tx.jobPosting.update({
        where: { id },
        data: {
          ...input,
          requiredSkills: input.requiredSkills && [
            ...new Set(input.requiredSkills.map(normalizeSkill)),
          ],
        },
      }),
    );
  });
}
