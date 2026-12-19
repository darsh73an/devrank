BEGIN;
CREATE TYPE "GuestResponseState" AS ENUM ('Draft', 'Failed', 'StaffConfirmed');
-- NULL preserves existing account replies and historical internal guest notes.
ALTER TABLE "SupportReply"
  ADD COLUMN "guestState" "GuestResponseState",
  ADD COLUMN "guestRecordedAt" TIMESTAMP(3);
COMMIT;
