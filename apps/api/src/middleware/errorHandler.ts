import type { ErrorRequestHandler } from "express";
import { ApiErrorResponseSchema } from "@devrank/contracts";
import { ZodError } from "zod";
import { PlatformError } from "../services/platformErrors";

type HttpError = Error & {
  status?: number;
  statusCode?: number;
  code?: string;
  details?: unknown;
  retryAt?: Date;
  type?: string;
};

export const errorHandler: ErrorRequestHandler = (
  error: HttpError,
  req,
  res,
  _next,
) => {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let message = "An unexpected error occurred";
  let details: unknown;
  if (error instanceof PlatformError) {
    ({ status, code, message } = error);
    details = {
      reason: error.reason,
      ...(error.upstream && { upstreamReason: error.upstream.reason }),
      ...(error.upstream?.retryAt && { retryAt: error.upstream.retryAt }),
    };
  } else if (error instanceof ZodError) {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "Request validation failed";
    details = error.issues;
  } else if (
    error.code === "P1001" ||
    error.status === 503 ||
    error.statusCode === 503
  ) {
    res.set("Retry-After", "5");
    status = 503;
    code = "SERVICE_UNAVAILABLE";
    message = "DevRank is temporarily unavailable. Try again shortly.";
  } else if (error.code === "P2002") {
    status = 409;
    code = "CONFLICT";
    message = "A record with this value already exists";
  } else if (error.status === 404 || error.statusCode === 404) {
    status = 404;
    code = "NOT_FOUND";
    message = error.message || "Resource not found";
  } else if (error.status === 409 || error.statusCode === 409) {
    status = 409;
    code = "CONFLICT";
    message = error.message || "The request conflicts with the current state";
  } else if (error.status === 401 || error.statusCode === 401) {
    status = 401;
    code = "UNAUTHORIZED";
    message = error.message || "Authentication required";
  } else if (error.status === 403 || error.statusCode === 403) {
    status = 403;
    code = error.code === "CONSENT_REQUIRED" ? error.code : "FORBIDDEN";
    message = error.message || "Access denied";
  } else if (error.status === 429 || error.statusCode === 429) {
    status = 429;
    code = "RATE_LIMITED";
    message =
      error.code === "COLLECTION_TRIGGER_PENALTY"
        ? "Too many collection attempts. Wait until the retry time and check collection status before trying again."
        : error.code === "OPERATION_RATE_LIMIT" ||
            error.code === "RECRUITER_RATE_LIMIT" ||
            error.code === "SUPPORT_RATE_LIMIT" ||
            error.code === "PROFESSIONAL_PROFILE_RATE_LIMIT" ||
            error.code === "ACCOUNT_SETTINGS_RATE_LIMIT" ||
            error.code === "NOTIFICATION_RATE_LIMIT"
          ? "Too many requests. Try again shortly."
          : "Collection cooldown is active";
    if (
      error.retryAt instanceof Date &&
      Number.isFinite(error.retryAt.getTime())
    ) {
      details = { retryAt: error.retryAt.toISOString() };
      res.set(
        "Retry-After",
        String(
          Math.max(1, Math.ceil((error.retryAt.getTime() - Date.now()) / 1000)),
        ),
      );
    }
  } else if (error.status === 502 || error.statusCode === 502) {
    status = 502;
    code = "EXTERNAL_SERVICE_ERROR";
    message = "External service request failed";
  } else if (error.status === 413 || error.statusCode === 413) {
    status = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request body exceeds the upload limit";
  } else if (error.status === 415 || error.statusCode === 415) {
    status = 415;
    code = "UNSUPPORTED_MEDIA_TYPE";
    message = "Unsupported request content type or encoding";
  } else if (error.type === "entity.parse.failed") {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "Request body contains invalid JSON";
  } else if (error.status === 400 || error.statusCode === 400) {
    status = 400;
    code = "VALIDATION_ERROR";
    message = error.message;
  }
  if (status === 500 || error.code === "P1001") {
    console.error("API request failed", {
      requestId: req.requestId,
      status,
      code,
      ...(error.code &&
        /^P\d{4}$/.test(error.code) && { prismaCode: error.code }),
    });
  }
  res.status(status).json(
    ApiErrorResponseSchema.parse({
      success: false,
      error: {
        code,
        message,
        ...(details === undefined ? {} : { details }),
        requestId: req.requestId,
      },
    }),
  );
};
