-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('draft', 'open', 'closed');

-- CreateEnum
CREATE TYPE "PipelineStage" AS ENUM ('shortlisted', 'screening', 'interview', 'offer', 'hired', 'rejected');

-- CreateTable
CREATE TABLE "CollectionRun" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "status" "CollectionStatus" NOT NULL DEFAULT 'pending',
    "triggeredBy" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSnapshot" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "collectionRunId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "collectionMethod" "CollectionMethod" NOT NULL,
    "rawPayload" JSONB NOT NULL,
    "normalizedMetrics" JSONB NOT NULL,
    "trustWeight" DOUBLE PRECISION NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepositoryEvidence" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "collectionRunId" TEXT NOT NULL,
    "repoFullName" TEXT NOT NULL,
    "repoUrl" TEXT NOT NULL,
    "description" TEXT,
    "primaryLanguage" TEXT,
    "stars" INTEGER NOT NULL DEFAULT 0,
    "forks" INTEGER NOT NULL DEFAULT 0,
    "isFork" BOOLEAN NOT NULL DEFAULT false,
    "commitCount" INTEGER NOT NULL DEFAULT 0,
    "lastPushedAt" TIMESTAMP(3),
    "detectedSignals" JSONB NOT NULL,
    "qualityScore" DOUBLE PRECISION NOT NULL,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepositoryEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeploymentVerification" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "collectionRunId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "isReachable" BOOLEAN NOT NULL,
    "httpStatus" INTEGER,
    "responseTimeMs" INTEGER,
    "hasSsl" BOOLEAN NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeploymentVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleScoringRule" (
    "id" TEXT NOT NULL,
    "role" "DeveloperRole" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "weights" JSONB NOT NULL,
    "thresholds" JSONB NOT NULL,
    "minEvidenceRules" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoleScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateScore" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "collectionRunId" TEXT NOT NULL,
    "role" "DeveloperRole" NOT NULL,
    "overallScore" DOUBLE PRECISION NOT NULL,
    "confidenceLevel" TEXT NOT NULL,
    "dataTrustScore" DOUBLE PRECISION NOT NULL,
    "isInsufficientData" BOOLEAN NOT NULL DEFAULT false,
    "componentBreakdown" JSONB NOT NULL,
    "evidenceSummary" JSONB NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedbackReport" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "candidateScoreId" TEXT NOT NULL,
    "role" "DeveloperRole" NOT NULL,
    "summary" TEXT NOT NULL,
    "strengths" JSONB NOT NULL,
    "gaps" JSONB NOT NULL,
    "actionPlan" JSONB NOT NULL,
    "groundingCitations" JSONB NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedbackReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPosting" (
    "id" TEXT NOT NULL,
    "recruiterProfileId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "targetRole" "DeveloperRole" NOT NULL,
    "experienceLevel" "ExperienceLevel",
    "location" TEXT,
    "isRemote" BOOLEAN NOT NULL DEFAULT false,
    "minScore" DOUBLE PRECISION,
    "requiredSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "JobStatus" NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineEntry" (
    "id" TEXT NOT NULL,
    "jobPostingId" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "stage" "PipelineStage" NOT NULL DEFAULT 'shortlisted',
    "notes" TEXT,
    "recruiterRating" INTEGER,
    "hiredOutcome" BOOLEAN,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PipelineEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CollectionRun_candidateProfileId_status_idx" ON "CollectionRun"("candidateProfileId", "status");

-- CreateIndex
CREATE INDEX "CollectionRun_createdAt_idx" ON "CollectionRun"("createdAt");

-- CreateIndex
CREATE INDEX "PlatformSnapshot_candidateProfileId_platform_idx" ON "PlatformSnapshot"("candidateProfileId", "platform");

-- CreateIndex
CREATE INDEX "PlatformSnapshot_collectionRunId_idx" ON "PlatformSnapshot"("collectionRunId");

-- CreateIndex
CREATE INDEX "RepositoryEvidence_candidateProfileId_collectionRunId_idx" ON "RepositoryEvidence"("candidateProfileId", "collectionRunId");

-- CreateIndex
CREATE INDEX "DeploymentVerification_candidateProfileId_collectionRunId_idx" ON "DeploymentVerification"("candidateProfileId", "collectionRunId");

-- CreateIndex
CREATE UNIQUE INDEX "RoleScoringRule_role_key" ON "RoleScoringRule"("role");

-- CreateIndex
CREATE INDEX "CandidateScore_candidateProfileId_role_idx" ON "CandidateScore"("candidateProfileId", "role");

-- CreateIndex
CREATE INDEX "CandidateScore_overallScore_idx" ON "CandidateScore"("overallScore");

-- CreateIndex
CREATE INDEX "CandidateScore_collectionRunId_idx" ON "CandidateScore"("collectionRunId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedbackReport_candidateScoreId_key" ON "FeedbackReport"("candidateScoreId");

-- CreateIndex
CREATE INDEX "FeedbackReport_candidateProfileId_idx" ON "FeedbackReport"("candidateProfileId");

-- CreateIndex
CREATE INDEX "JobPosting_targetRole_status_idx" ON "JobPosting"("targetRole", "status");

-- CreateIndex
CREATE INDEX "JobPosting_recruiterProfileId_idx" ON "JobPosting"("recruiterProfileId");

-- CreateIndex
CREATE INDEX "PipelineEntry_candidateProfileId_idx" ON "PipelineEntry"("candidateProfileId");

-- CreateIndex
CREATE INDEX "PipelineEntry_updatedByUserId_idx" ON "PipelineEntry"("updatedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineEntry_jobPostingId_candidateProfileId_key" ON "PipelineEntry"("jobPostingId", "candidateProfileId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- AddForeignKey
ALTER TABLE "CollectionRun" ADD CONSTRAINT "CollectionRun_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSnapshot" ADD CONSTRAINT "PlatformSnapshot_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSnapshot" ADD CONSTRAINT "PlatformSnapshot_collectionRunId_fkey" FOREIGN KEY ("collectionRunId") REFERENCES "CollectionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryEvidence" ADD CONSTRAINT "RepositoryEvidence_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryEvidence" ADD CONSTRAINT "RepositoryEvidence_collectionRunId_fkey" FOREIGN KEY ("collectionRunId") REFERENCES "CollectionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeploymentVerification" ADD CONSTRAINT "DeploymentVerification_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeploymentVerification" ADD CONSTRAINT "DeploymentVerification_collectionRunId_fkey" FOREIGN KEY ("collectionRunId") REFERENCES "CollectionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateScore" ADD CONSTRAINT "CandidateScore_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateScore" ADD CONSTRAINT "CandidateScore_collectionRunId_fkey" FOREIGN KEY ("collectionRunId") REFERENCES "CollectionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_candidateScoreId_fkey" FOREIGN KEY ("candidateScoreId") REFERENCES "CandidateScore"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPosting" ADD CONSTRAINT "JobPosting_recruiterProfileId_fkey" FOREIGN KEY ("recruiterProfileId") REFERENCES "RecruiterProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineEntry" ADD CONSTRAINT "PipelineEntry_jobPostingId_fkey" FOREIGN KEY ("jobPostingId") REFERENCES "JobPosting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineEntry" ADD CONSTRAINT "PipelineEntry_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineEntry" ADD CONSTRAINT "PipelineEntry_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
