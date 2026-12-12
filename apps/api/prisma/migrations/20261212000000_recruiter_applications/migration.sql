BEGIN;

-- CreateEnum
CREATE TYPE "RecruiterApplicationStatus" AS ENUM ('Pending', 'Approved', 'Rejected');

-- DropIndex
DROP INDEX "RecruiterInvitation_email_key";

-- AlterTable
ALTER TABLE "RecruiterInvitation" ADD COLUMN "applicationId" TEXT;

-- CreateTable
CREATE TABLE "RecruiterApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "status" "RecruiterApplicationStatus" NOT NULL DEFAULT 'Pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,

    CONSTRAINT "RecruiterApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecruiterApplication_userId_createdAt_idx" ON "RecruiterApplication"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RecruiterApplication_status_createdAt_idx" ON "RecruiterApplication"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecruiterInvitation_applicationId_key" ON "RecruiterInvitation"("applicationId");

-- AddForeignKey
ALTER TABLE "RecruiterApplication" ADD CONSTRAINT "RecruiterApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruiterInvitation" ADD CONSTRAINT "RecruiterInvitation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "RecruiterApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Legacy invitations retain their original email uniqueness.
CREATE UNIQUE INDEX "RecruiterInvitation_legacy_email_key" ON "RecruiterInvitation"("email") WHERE "applicationId" IS NULL;
CREATE UNIQUE INDEX "RecruiterApplication_active_user_key" ON "RecruiterApplication"("userId") WHERE status IN ('Pending', 'Approved');

COMMIT;
