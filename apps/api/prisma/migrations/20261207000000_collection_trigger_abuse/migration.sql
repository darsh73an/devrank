CREATE TABLE "CollectionTriggerAbuse" (
    "candidateProfileId" TEXT NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "rejectedCount" INTEGER NOT NULL,
    "penaltyUntil" TIMESTAMP(3),

    CONSTRAINT "CollectionTriggerAbuse_pkey" PRIMARY KEY ("candidateProfileId")
);

ALTER TABLE "CollectionTriggerAbuse" ADD CONSTRAINT "CollectionTriggerAbuse_candidateProfileId_fkey"
    FOREIGN KEY ("candidateProfileId") REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
