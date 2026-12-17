import express from "express";
import request from "supertest";
import { Webhook } from "svix";
import { describe, expect, it, vi } from "vitest";
import { createWebhooksRouter } from "../src/routes/webhooks";

vi.mock("../src/db", () => ({ prisma: {} }));

const secret =
  "whsec_" + Buffer.from("disposable-contract-secret").toString("base64");
function app() {
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const server = express();
  server.use(
    express.json({
      verify(req, _res, bytes) {
        Object.assign(req, { rawBody: bytes.toString("utf8") });
      },
    }),
  );
  server.use(createWebhooksRouter());
  server.use(
    (
      error: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(error.status ?? 500).json({ message: error.message });
    },
  );
  return server;
}
function headers(payload: string, date = new Date()) {
  return {
    "svix-id": "msg_disposable",
    "svix-timestamp": String(Math.floor(date.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign("msg_disposable", date, payload),
  };
}
describe("installed Svix contract", () => {
  it("returns undefined on successful authentication", () => {
    const payload = '{"type":"user.updated","data":{"id":"synthetic"}}';
    expect(
      new Webhook(secret).verify(payload, headers(payload)),
    ).toBeUndefined();
  });
  it.each(["tampered", "missing", "expired", "malformed"])(
    "rejects %s before database access",
    async (kind) => {
      const payload = JSON.stringify({
        type: "user.updated",
        data: kind === "malformed" ? {} : { id: "synthetic" },
      });
      const signed = headers(
        payload,
        kind === "expired" ? new Date(Date.now() - 600_000) : new Date(),
      );
      const response = await request(app())
        .post("/clerk")
        .set("Content-Type", "application/json")
        .set(kind === "missing" ? {} : signed)
        .send(kind === "tampered" ? payload + " " : payload);
      expect(response.status).toBe(400);
    },
  );
});
