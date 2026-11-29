import {
  JobPostingSchema,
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
    await prisma.jobPosting.create({ data: { ...input, recruiterProfileId } }),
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

export async function editJob(
  recruiterProfileId: string,
  id: string,
  input: UpdateJobPosting,
  closing = false,
) {
  return prisma.$transaction(async (tx) => {
    const where = { id, recruiterProfileId };
    const result = await tx.jobPosting.updateMany({
      where: { ...where, status: { not: "closed" } },
      data: input,
    });
    const job = await tx.jobPosting.findUnique({ where });
    if (!job) throw jobNotFound();
    if (!result.count && !closing)
      throw Object.assign(new Error("Closed jobs cannot be edited"), {
        status: 409,
      });
    return serialize(job);
  });
}
