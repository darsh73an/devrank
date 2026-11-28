import {
  CollectionFailureSchema as failureSchema,
  CollectionUpstreamIssueSchema as upstreamIssueSchema,
} from "@devrank/contracts";
import type { z } from "zod";

export { failureSchema, upstreamIssueSchema };
export type Failure = z.infer<typeof failureSchema>;
export type UpstreamIssue = z.infer<typeof upstreamIssueSchema>;

export class CollectionStopped extends Error {
  constructor(readonly failure: Failure) {
    super(failure.code);
  }
}

export class RetryCollection extends Error {
  constructor(readonly failure: Failure) {
    super(failure.code);
  }
}

export function retryable(issue: UpstreamIssue) {
  return (
    issue.reason === "rate_limited" ||
    issue.reason === "timeout" ||
    issue.reason === "network_error" ||
    issue.reason === "request_failed" ||
    issue.reason === "dns_failed" ||
    (["http_error", "http_status"].includes(issue.reason) &&
      (issue.status ?? 0) >= 500)
  );
}
