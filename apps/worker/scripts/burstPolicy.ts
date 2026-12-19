import assert from "node:assert/strict";

export function checkBurst(
  responses: {
    status: number;
    retry: string | null;
    body: {
      data?: { id: string };
      error?: { code: string; message: string; details?: { retryAt?: string } };
    };
  }[],
  runId: string,
  threshold: number,
  penalty: Date | null,
  penaltyMs: number,
) {
  assert.equal(responses.length, 100);
  const counts = { accepted: 0, conflicts: 0, penalties: 0 };
  for (const { status, body, retry } of responses) {
    if (status === 202) {
      assert.equal(body.data?.id, runId);
      counts.accepted++;
    } else if (status === 409) {
      assert.equal(body.error?.code, "CONFLICT");
      assert.equal(
        body.error.message,
        "A collection run is already in progress. Check collection status and retry after it finishes.",
      );
      assert.equal(retry, null);
      counts.conflicts++;
    } else {
      assert.equal(status, 429);
      assert.equal(body.error?.code, "RATE_LIMITED");
      assert.equal(
        body.error.message,
        "Too many collection attempts. Wait until the retry time and check collection status before trying again.",
      );
      assert(penalty);
      assert.equal(body.error.details?.retryAt, penalty.toISOString());
      assert(
        retry &&
          /^[1-9]\d*$/.test(retry) &&
          Number(retry) <= Math.ceil(penaltyMs / 1000),
      );
      counts.penalties++;
    }
  }
  assert.deepEqual(counts, {
    accepted: 1,
    conflicts: threshold - 1,
    penalties: 100 - threshold,
  });
}
