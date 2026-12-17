ALTER TABLE "CandidateProfile" ADD COLUMN "githubDisconnected" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlatformAccount" ADD COLUMN "proofSource" TEXT, ADD COLUMN "providerId" TEXT;
