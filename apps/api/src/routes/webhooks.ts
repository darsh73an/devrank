import { cancelApplications } from "../services/recruiterInvitations";
import { deletionKey, eraseAccount } from "../services/accountDeletion";
import { PlatformError } from "../services/platformErrors";
import { Router } from "express";
import { Webhook } from "svix";
import { ApiSuccessResponseSchema } from "@devrank/contracts";
import { z } from "zod";
import { prisma } from "../db";
import type { Prisma } from "../generated/prisma/client";
import { linkPlatformAccount } from "../services/platformAccounts";
import { lockCandidateProfile } from "../services/candidateProfiles";

export type WebhookVerifier = (
  payload: string,
  headers: Record<string, string>,
  secret: string,
) => unknown;
const verifySvix: WebhookVerifier = (payload, headers, secret) =>
  new Webhook(secret).verify(payload, headers);

const verification = z.object({ status: z.string() }).nullable().optional();
const eventSchema = z.object({
  type: z.string().min(1),
  timestamp: z.number().int().positive().optional(),
  data: z.object({
    id: z.string().min(1),
    updated_at: z.number().int().positive().optional(),
    first_name: z.string().nullable().optional(),
    last_name: z.string().nullable().optional(),
    primary_email_address_id: z.string().nullable().optional(),
    email_addresses: z
      .array(
        z.object({
          id: z.string(),
          email_address: z.email(),
          verification,
        }),
      )
      .optional(),
    external_accounts: z
      .array(
        z.object({
          id: z.string().optional(),
          provider: z.string(),
          provider_user_id: z.string().optional(),
          username: z.string().nullable().optional(),
          verification,
        }),
      )
      .optional(),
  }),
});
export function createWebhooksRouter(verify: WebhookVerifier = verifySvix) {
  const router = Router();
  router.post("/clerk", async (req, res, next) => {
    try {
      const secret = process.env.CLERK_WEBHOOK_SECRET;
      if (!secret)
        throw Object.assign(
          new Error("Webhook verification is not configured"),
          { status: 500 },
        );
      const headers = {
        "svix-id": req.header("svix-id") ?? "",
        "svix-timestamp": req.header("svix-timestamp") ?? "",
        "svix-signature": req.header("svix-signature") ?? "",
      };
      const payload = Buffer.isBuffer(req.body)
        ? req.body.toString("utf8")
        : (req as typeof req & { rawBody?: string }).rawBody;
      try {
        if (
          Buffer.isBuffer(req.body) &&
          !req.body.equals(Buffer.from(payload ?? "", "utf8"))
        )
          throw new Error("Invalid UTF-8");
        if (payload === undefined) throw new Error("Missing raw payload");
        verify(payload, headers, secret);
      } catch {
        throw Object.assign(new Error("Invalid webhook signature"), {
          status: 400,
        });
      }
      let event: z.infer<typeof eventSchema>;
      try {
        event = eventSchema.parse(JSON.parse(payload!));
      } catch {
        throw Object.assign(new Error("Invalid webhook payload"), {
          status: 400,
        });
      }
      const data = event.data;
      const transaction = async (
        mutate: (tx: Prisma.TransactionClient) => Promise<void>,
      ) => {
        // An authenticated creation timestamp is required; delivery timestamps are not event order.
        const version = data.updated_at ?? event.timestamp;
        if (!version || !headers["svix-id"])
          throw Object.assign(new Error("Missing event ordering metadata"), {
            status: 400,
          });
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.id}, 0))`;
          if (
            await tx.clerkDelivery.findUnique({
              where: { id: headers["svix-id"] },
            })
          )
            return;
          const state = await tx.clerkSyncState.findFirst({
            where: { subject: { in: [data.id, deletionKey(data.id)] } },
            orderBy: { deleted: "desc" },
          });
          if (
            !state?.deleted &&
            (!state ||
              BigInt(version) > state.updatedAtMs ||
              (BigInt(version) === state.updatedAtMs &&
                BigInt(event.timestamp ?? 0) > state.eventAtMs) ||
              event.type === "user.deleted")
          ) {
            if (typeof mutate === "function") await mutate(tx);
            await tx.clerkSyncState.upsert({
              where: { subject: data.id },
              create: {
                subject:
                  event.type === "user.deleted"
                    ? deletionKey(data.id)
                    : data.id,
                updatedAtMs: BigInt(version),
                eventAtMs: BigInt(event.timestamp ?? 0),
                deleted: event.type === "user.deleted",
              },
              update: {
                subject:
                  event.type === "user.deleted"
                    ? deletionKey(data.id)
                    : data.id,
                updatedAtMs: BigInt(version),
                eventAtMs: BigInt(event.timestamp ?? 0),
                deleted: event.type === "user.deleted",
              },
            });
          }
          await tx.clerkDelivery.create({ data: { id: headers["svix-id"] } });
        });
      };
      if (event.type === "user.updated") {
        const email =
          data.email_addresses?.find(
            (item) =>
              item.id === data.primary_email_address_id &&
              item.verification?.status === "verified",
          )?.email_address ?? null;
        const github = data.external_accounts?.find(
          (account) =>
            ["github", "oauth_github"].includes(
              String(account.provider).toLowerCase(),
            ) && account.verification?.status === "verified",
        );
        const githubHandle = github?.username;
        const name =
          [data.first_name, data.last_name].filter(Boolean).join(" ") || null;
        await transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { clerkUserId: data.id },
          });
          if (!user) return;
          await tx.user.update({
            where: { id: user.id },
            data: {
              ...(data.email_addresses !== undefined && {
                email: email?.toLowerCase() ?? null,
              }),
              ...((data.first_name !== undefined ||
                data.last_name !== undefined) && { name }),
            },
          });
          if (
            user.role === "candidate" &&
            data.email_addresses !== undefined &&
            user.email !== (email?.toLowerCase() ?? null)
          )
            await cancelApplications(tx, user.id);
          if (
            user.role === "candidate" &&
            data.external_accounts !== undefined
          ) {
            const candidate = await lockCandidateProfile(tx, user.id);
            if (candidate) {
              const current = await tx.platformAccount.findUnique({
                where: {
                  candidateProfileId_platform: {
                    candidateProfileId: candidate.id,
                    platform: "gitlab",
                  },
                },
              });
              // A reconnect can overtake the disconnect. Match the original
              // Clerk connection even when the GitLab user ID is unchanged.
              if (
                current?.isVerified &&
                current.proofSource === "clerk" &&
                !data.external_accounts.some(
                  (account) =>
                    ["gitlab", "oauth_gitlab"].includes(
                      account.provider.toLowerCase(),
                    ) &&
                    (account.id === undefined ||
                      !current.clerkExternalAccountId ||
                      account.id === current.clerkExternalAccountId) &&
                    (account.verification === undefined ||
                      account.verification?.status === "verified") &&
                    (account.provider_user_id === undefined ||
                      account.provider_user_id === current.providerId) &&
                    (account.username === undefined ||
                      account.username?.toLowerCase() ===
                        current.handle.toLowerCase()),
                )
              )
                await tx.platformAccount.update({
                  where: { id: current.id },
                  data: {
                    isVerified: false,
                    ownershipEndedAt: new Date(),
                    lastSyncedAt: null,
                  },
                });
            }
            const providerAccount = data.external_accounts.find((account) =>
              ["github", "oauth_github"].includes(
                account.provider.toLowerCase(),
              ),
            );
            // Omitted proof fields are a partial observation, not removal.
            if (
              providerAccount &&
              (providerAccount.provider_user_id === undefined ||
                providerAccount.verification?.status === undefined ||
                providerAccount.username === undefined)
            )
              return;
            const profile = candidate;
            const preferences =
              profile &&
              (await tx.candidateProfile.findUnique({
                where: { id: profile.id },
              }));
            const existing =
              profile &&
              (await tx.platformAccount.findUnique({
                where: {
                  candidateProfileId_platform: {
                    candidateProfileId: profile.id,
                    platform: "github",
                  },
                },
              }));
            if (
              existing?.proofSource === "clerk" &&
              (!githubHandle ||
                existing.providerId !== github?.provider_user_id ||
                existing.handle !== githubHandle)
            ) {
              await tx.platformAccount.update({
                where: { id: existing.id },
                data: {
                  isVerified: false,
                  ownershipEndedAt: new Date(),
                  lastSyncedAt: null,
                },
              });
            }
            if (
              profile &&
              !preferences?.githubDisconnected &&
              githubHandle &&
              github?.provider_user_id &&
              (!existing || existing.proofSource === "clerk")
            ) {
              try {
                await linkPlatformAccount(
                  tx,
                  profile.id,
                  { platform: "github", handle: githubHandle },
                  githubHandle,
                  github.provider_user_id,
                );
              } catch (error) {
                // Keep the previous proof revoked even if the new handle is claimed.
                if (
                  !(error instanceof PlatformError) ||
                  error.reason !== "duplicate_account"
                )
                  throw error;
              }
            }
          }
        });
      } else if (event.type === "user.deleted" && data.id) {
        await transaction(async (tx) => {
          await eraseAccount(tx, data.id);
        });
      }
      res.status(200).json(
        ApiSuccessResponseSchema(z.object({ received: z.boolean() })).parse({
          success: true,
          data: { received: true },
          requestId: req.requestId,
        }),
      );
    } catch (error) {
      next(error);
    }
  });
  return router;
}
export const webhooksRouter = createWebhooksRouter();
