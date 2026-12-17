BEGIN;

ALTER TABLE "PlatformAccount"
  ADD COLUMN "proofId" TEXT,
  ADD COLUMN "proofExpiresAt" TIMESTAMP(3),
  ADD COLUMN "ownershipEndedAt" TIMESTAMP(3),
  ADD COLUMN "crossReferencedAt" TIMESTAMP(3);

-- R1 used the same proofSource for challenge and cross-link success.
WITH latest_success AS (
  SELECT DISTINCT ON (audit."entityId") audit."entityId", audit.action, audit."createdAt"
  FROM "AuditLog" audit
  JOIN "PlatformAccount" account ON account.id = audit."entityId"
  JOIN "CandidateProfile" profile ON profile.id = account."candidateProfileId"
  WHERE audit."entityType" = 'PlatformAccount'
    AND audit."actorUserId" = profile."userId"
    AND audit.metadata->>'platform' = account.platform::text
    AND audit.action IN ('candidate.platform_verified', 'candidate.platform_cross_link_verified')
    AND abs(extract(epoch FROM (audit."createdAt" - account."verifiedAt"))) <= 120
  ORDER BY audit."entityId", audit."createdAt" DESC, audit.action ASC, audit.id DESC
)
UPDATE "PlatformAccount" account
SET "proofId" = gen_random_uuid()::text,
    "proofSource" = 'challenge',
    "proofExpiresAt" = account."verifiedAt" + interval '90 days'
FROM latest_success audit
WHERE account.id = audit."entityId" AND account."isVerified"
  AND (account."proofSource" IS NULL OR account."proofSource" = 'challenge')
  AND audit.action = 'candidate.platform_verified'
  AND account.platform IN ('github', 'leetcode', 'codeforces', 'codewars', 'atcoder')
  AND account."verifiedAt" + interval '90 days' > CURRENT_TIMESTAMP;

UPDATE "PlatformAccount"
SET "proofId" = gen_random_uuid()::text
WHERE "isVerified" AND platform = 'github' AND "proofSource" = 'clerk'
  AND nullif(btrim("providerId"), '') IS NOT NULL AND "verifiedAt" IS NOT NULL;

UPDATE "PlatformAccount"
SET "isVerified" = false,
    "ownershipEndedAt" = CURRENT_TIMESTAMP,
    "proofSource" = NULL,
    "providerId" = NULL,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "isVerified" AND "proofId" IS NULL;

-- A renamed provider account can be represented by several old handles.
-- Require a fresh claim when more than one profile has the same stable ID.
WITH conflicted AS (
  SELECT platform, "providerId"
  FROM "PlatformAccount"
  WHERE "isVerified" AND "providerId" IS NOT NULL
  GROUP BY platform, "providerId" HAVING count(*) > 1
)
UPDATE "PlatformAccount" account
SET "isVerified" = false, "ownershipEndedAt" = CURRENT_TIMESTAMP,
    "proofId" = NULL, "proofSource" = NULL, "providerId" = NULL,
    "updatedAt" = CURRENT_TIMESTAMP
FROM conflicted
WHERE account."isVerified" AND account.platform = conflicted.platform
  AND account."providerId" = conflicted."providerId";

CREATE UNIQUE INDEX "PlatformAccount_verified_provider_id_key"
ON "PlatformAccount" ("platform", "providerId")
WHERE "isVerified" AND "providerId" IS NOT NULL;

-- Preserve historical notifications and correct their wording and pending delivery.
UPDATE "Notification" notice
SET "eventKey" = 'platformCrossReferenced:' || audit.id,
    title = 'Platform link found',
    message = 'DevRank found a profile link on GitHub. Destination ownership requires direct proof.'
FROM "AuditLog" audit
WHERE audit.action = 'candidate.platform_cross_link_verified'
  AND notice."userId" = audit."actorUserId"
  AND notice."eventKey" = 'platformVerified:' || audit.id;

UPDATE "NotificationOutbox" notice
SET "eventKey" = 'platformCrossReferenced:' || audit.id, kind = 'platformCrossReferenced'
FROM "AuditLog" audit
WHERE audit.action = 'candidate.platform_cross_link_verified'
  AND notice."userId" = audit."actorUserId"
  AND notice."eventKey" = 'platformVerified:' || audit.id;

UPDATE "NotificationRecovery" notice
SET "eventKey" = 'platformCrossReferenced:' || audit.id, kind = 'platformCrossReferenced'
FROM "AuditLog" audit
WHERE audit.action = 'candidate.platform_cross_link_verified'
  AND notice."userId" = audit."actorUserId"
  AND notice."eventKey" = 'platformVerified:' || audit.id;

COMMIT;
