CREATE TYPE "NotificationCategory" AS ENUM ('evaluation', 'verification', 'application', 'recruitment', 'support', 'operations');

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "message" VARCHAR(240) NOT NULL,
    "destination" VARCHAR(200) NOT NULL,
    "eventKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Notification_userId_eventKey_key" ON "Notification"("userId", "eventKey");
CREATE INDEX "Notification_userId_createdAt_id_idx" ON "Notification"("userId", "createdAt", "id");
CREATE INDEX "Notification_userId_category_createdAt_id_idx" ON "Notification"("userId", "category", "createdAt", "id");
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");
CREATE INDEX "Notification_unread_idx" ON "Notification"("userId", "createdAt", "id") WHERE "readAt" IS NULL;
CREATE INDEX "Notification_category_unread_idx" ON "Notification"("userId", "category", "createdAt", "id") WHERE "readAt" IS NULL;

CREATE TABLE "NotificationOutbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" TEXT NOT NULL,
    "eventKey" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(48) NOT NULL,
    "reference" VARCHAR(128),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NotificationOutbox_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "NotificationOutbox_userId_eventKey_key" ON "NotificationOutbox"("userId", "eventKey");
CREATE INDEX "NotificationOutbox_createdAt_idx" ON "NotificationOutbox"("createdAt");
CREATE INDEX "NotificationOutbox_pending_idx" ON "NotificationOutbox"("availableAt", "id") WHERE "processedAt" IS NULL;
