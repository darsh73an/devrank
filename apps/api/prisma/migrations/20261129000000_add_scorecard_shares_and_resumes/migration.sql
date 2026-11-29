ALTER TYPE "ConsentPurpose" ADD VALUE 'scorecard_sharing';
ALTER TYPE "ConsentPurpose" ADD VALUE 'resume_sharing';

CREATE TABLE "ScorecardShare" (
    "candidateProfileId" TEXT NOT NULL,
    "candidateScoreId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScorecardShare_pkey" PRIMARY KEY ("candidateProfileId")
);

CREATE TABLE "CandidateResume" (
    "id" TEXT NOT NULL,
    "candidateProfileId" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CandidateResume_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScorecardShare_tokenHash_key" ON "ScorecardShare"("tokenHash");
CREATE INDEX "ScorecardShare_candidateScoreId_idx" ON "ScorecardShare"("candidateScoreId");
CREATE UNIQUE INDEX "CandidateResume_candidateProfileId_key" ON "CandidateResume"("candidateProfileId");

ALTER TABLE "ScorecardShare" ADD CONSTRAINT "ScorecardShare_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScorecardShare" ADD CONSTRAINT "ScorecardShare_candidateScoreId_fkey" FOREIGN KEY ("candidateScoreId") REFERENCES "CandidateScore"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CandidateResume" ADD CONSTRAINT "CandidateResume_candidateProfileId_fkey" FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
