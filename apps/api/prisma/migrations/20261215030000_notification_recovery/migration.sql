BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "NotificationRecovery" (
    "userId" TEXT NOT NULL,
    "eventKey" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(48) NOT NULL,
    "reference" VARCHAR(128),
    "createdAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NotificationRecovery_pkey" PRIMARY KEY ("userId", "eventKey"),
    CONSTRAINT "NotificationRecovery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "NotificationRecovery_createdAt_idx" ON "NotificationRecovery"("createdAt");

ALTER TABLE "NotificationOutbox"
    ALTER COLUMN "createdAt" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    ALTER COLUMN "availableAt" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');

COMMIT;
