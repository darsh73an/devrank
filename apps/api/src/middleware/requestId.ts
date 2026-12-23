import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      authUser?: AuthenticatedUser;
    }
  }
}

export type AuthenticatedUser = {
  id: string;
  clerkUserId: string;
  email: string | null;
  name: string | null;
  imageUrl?: string;
  role: "candidate" | "recruiter" | "admin";
  onboardingComplete: boolean;
  verifiedGithubHandle?: string;
  githubProviderId?: string;
  clerkUpdatedAtMs?: number;
  gitlab?: { handle: string; providerId: string; externalAccountId: string };
};

export function requestId(req: Request, res: Response, next: NextFunction) {
  const supplied = req.header("x-request-id");
  req.requestId =
    supplied && /^[\w.-]{1,128}$/.test(supplied) ? supplied : randomUUID();
  res.setHeader("x-request-id", req.requestId);
  next();
}
