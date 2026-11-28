-- Unverified accounts may share a handle, but a verified handle has one owner.
CREATE UNIQUE INDEX "PlatformAccount_verified_platform_handle_key"
ON "PlatformAccount" ("platform", lower("handle"))
WHERE "isVerified";
