-- DropForeignKey
ALTER TABLE "RecruiterInvitation" DROP CONSTRAINT "RecruiterInvitation_invitedByUserId_fkey";

-- AlterTable
ALTER TABLE "RecruiterInvitation" ALTER COLUMN "invitedByUserId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "RecruiterInvitation" ADD CONSTRAINT "RecruiterInvitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
