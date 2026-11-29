import { Router } from "express";
import { Webhook } from "svix";
import { ApiSuccessResponseSchema } from "@devrank/contracts";
import { z } from "zod";
import { prisma } from "../db";
import { linkPlatformAccount } from "../services/platformAccounts";
import { lockCandidateProfile } from "../services/candidateProfiles";

export type WebhookVerifier = (
  payload: string,
  headers: Record<string, string>,
  secret: string,
) => { type: string; data: Record<string, any> };
const verifySvix: WebhookVerifier = (payload, headers, secret) =>
  new Webhook(secret).verify(payload, headers) as unknown as {
    type: string;
    data: Record<string, any>;
  };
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
      let event: ReturnType<WebhookVerifier>;
      try {
        event = verify(
          (req as typeof req & { rawBody?: string }).rawBody ??
            JSON.stringify(req.body),
          headers,
          secret,
        );
      } catch {
        throw Object.assign(new Error("Invalid webhook signature"), {
          status: 400,
        });
      }
      const data = event.data;
      if (event.type === "user.updated") {
        const email =
          data.email_addresses?.find(
            (item: any) =>
              item.id === data.primary_email_address_id &&
              item.verification?.status === "verified",
          )?.email_address ?? null;
        const github = data.external_accounts?.find(
          (account: any) =>
            ["github", "oauth_github"].includes(
              String(account.provider).toLowerCase(),
            ) && account.verification?.status === "verified",
        );
        const githubHandle = github?.username;
        const name =
          [data.first_name, data.last_name].filter(Boolean).join(" ") || null;
        await prisma.$transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { clerkUserId: data.id },
          });
          if (!user) return;
          await tx.user.update({
            where: { id: user.id },
            data: { email: email?.toLowerCase() ?? null, name },
          });
          if (typeof githubHandle === "string" && githubHandle) {
            const profile = await lockCandidateProfile(tx, user.id);
            if (profile) {
              await linkPlatformAccount(
                tx,
                profile.id,
                { platform: "github", handle: githubHandle },
                githubHandle,
              );
            }
          }
        });
      } else if (event.type === "user.deleted" && data.id) {
        await prisma.$transaction(async (tx) => {
          const user = await tx.user.findUnique({
            where: { clerkUserId: data.id },
          });
          if (!user) return;
          await tx.auditLog.create({
            data: {
              action: "auth.user_deleted",
              entityType: "User",
              entityId: user.id,
              metadata: { clerkUserId: data.id },
            },
          });
          await tx.user.delete({ where: { id: user.id } });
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
