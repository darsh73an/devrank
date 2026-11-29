import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";
import { candidateConsentGranted } from "./candidateConsents";
import {
  lockCandidateProfileForSharing,
  withCandidateProfile,
} from "./candidateProfiles";
import { validateResumePdf } from "./resumePdf";

const maxSize = 10 * 1024 * 1024;
export const resumeMaxBytes = () =>
  z.coerce
    .number()
    .int()
    .min(1)
    .max(maxSize)
    .catch(5 * 1024 * 1024)
    .parse(process.env.RESUME_MAX_BYTES);
const notFound = () =>
  Object.assign(new Error("Resume not found"), { status: 404 });

async function readResume(
  tx: Prisma.TransactionClient,
  candidateProfileId: string,
) {
  const resume = await tx.candidateResume.findUnique({
    where: { candidateProfileId },
    select: { content: true },
  });
  if (!resume) throw notFound();
  return Buffer.from(resume.content);
}

export async function uploadCandidateResume(userId: string, content: Buffer) {
  if (content.length > resumeMaxBytes())
    throw Object.assign(new Error("Resume exceeds the upload limit"), {
      status: 413,
    });
  await validateResumePdf(content);
  const bytes = new Uint8Array(content);
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const id = randomUUID();
    const resume = await tx.candidateResume.upsert({
      where: { candidateProfileId },
      create: { id, candidateProfileId, content: bytes },
      update: { id, content: bytes },
      select: { id: true, updatedAt: true },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "candidate.resume_uploaded",
        entityType: "CandidateResume",
        entityId: id,
        metadata: { sizeBytes: content.length },
      },
    });
    return {
      id: resume.id,
      sizeBytes: content.length,
      uploadedAt: resume.updatedAt.toISOString(),
    };
  });
}

export async function getCandidateResumeStatus(userId: string) {
  const profile = await prisma.candidateProfile.findUnique({
    where: { userId },
    select: { resume: { select: { id: true } } },
  });
  if (!profile)
    throw Object.assign(new Error("Candidate profile not found"), {
      status: 404,
    });
  return { hasResume: Boolean(profile.resume), maxBytes: resumeMaxBytes() };
}

export function getCandidateResume(userId: string) {
  return withCandidateProfile(userId, readResume);
}

export function deleteCandidateResume(userId: string) {
  return withCandidateProfile(userId, async (tx, candidateProfileId) => {
    const deleted = await tx.candidateResume.deleteMany({
      where: { candidateProfileId },
    });
    if (deleted.count)
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "candidate.resume_deleted",
          entityType: "CandidateProfile",
          entityId: candidateProfileId,
        },
      });
  });
}

export function getRecruiterResume(
  userId: string,
  candidateProfileId: string,
  jobId?: string,
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockCandidateProfileForSharing(tx, candidateProfileId)))
      throw notFound();
    const entry = await tx.pipelineEntry.findFirst({
      where: {
        candidateProfileId,
        jobPosting: {
          id: jobId,
          status: "open",
          blindReview: false,
          recruiterProfile: { userId, user: { role: "recruiter" } },
        },
      },
      select: { id: true },
    });
    if (
      !entry ||
      !(await candidateConsentGranted(
        tx,
        candidateProfileId,
        "recruiter_discovery",
      )) ||
      !(await candidateConsentGranted(tx, candidateProfileId, "resume_sharing"))
    )
      throw notFound();
    return readResume(tx, candidateProfileId);
  });
}
