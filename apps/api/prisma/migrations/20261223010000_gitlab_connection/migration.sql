-- A replacement Clerk connection can have the same GitLab user ID.
-- Existing proofs have no reliable connection ID to backfill.
ALTER TABLE "PlatformAccount" ADD COLUMN "clerkExternalAccountId" TEXT;
