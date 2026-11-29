ALTER TABLE "PipelineEntry"
  ADD COLUMN "interviewFeedback" TEXT,
  ADD COLUMN "candidateScoreId" TEXT;

CREATE INDEX "PipelineEntry_candidateScoreId_idx" ON "PipelineEntry"("candidateScoreId");

ALTER TABLE "PipelineEntry"
  ADD CONSTRAINT "PipelineEntry_candidateScoreId_fkey"
  FOREIGN KEY ("candidateScoreId") REFERENCES "CandidateScore"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
