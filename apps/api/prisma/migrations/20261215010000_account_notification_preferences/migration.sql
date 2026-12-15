CREATE TABLE "AccountNotificationPreferences" (
    "userId" TEXT NOT NULL,
    "evaluationCompleted" BOOLEAN NOT NULL DEFAULT false,
    "evaluationFailed" BOOLEAN NOT NULL DEFAULT false,
    "recruiterApplicationUpdates" BOOLEAN NOT NULL DEFAULT false,
    "supportTicketReplies" BOOLEAN NOT NULL DEFAULT false,
    "recruitmentActivity" BOOLEAN NOT NULL DEFAULT false,
    "platformVerificationUpdates" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AccountNotificationPreferences_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "AccountNotificationPreferences_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
