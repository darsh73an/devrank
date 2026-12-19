import { afterEach, expect, it, vi } from "vitest";
import {
  drainNotifications,
  startNotificationDelivery,
} from "../src/notifications";
import type { PrismaClient } from "../src/prisma";
const batch = vi.hoisted(() => vi.fn());
vi.mock("@devrank/api/notifications", () => ({
  deliverNotificationBatch: batch,
  notificationBatchSize: 50,
  notificationBacklog: vi.fn(),
  pruneNotifications: vi.fn(),
}));
const full = { claimed: 50, recovered: 0, retries: 0, failures: 0 };
const client = {} as PrismaClient;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  batch.mockReset();
});
it("stops at five full batches or two seconds and stops on partial work", async () => {
  batch.mockResolvedValue(full);
  expect((await drainNotifications(client)).claimed).toBe(250);
  batch.mockResolvedValueOnce({ ...full, claimed: 10 });
  expect((await drainNotifications(client)).batches).toBe(1);
  const clock = vi
    .spyOn(performance, "now")
    .mockReturnValue(2100)
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(1);
  expect((await drainNotifications(client)).batches).toBe(1);
  clock.mockRestore();
});
it("never overlaps and joins the in-flight batch on shutdown", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const gate = Promise.withResolvers<typeof full>();
  batch.mockReturnValue(gate.promise);
  const close = startNotificationDelivery(client);
  await vi.advanceTimersByTimeAsync(30000);
  expect(batch).toHaveBeenCalledTimes(1);
  let closed = false;
  const done = close().then(() => {
    closed = true;
  });
  await Promise.resolve();
  expect(closed).toBe(false);
  gate.resolve(full);
  await done;
  await vi.advanceTimersByTimeAsync(30000);
  expect(batch).toHaveBeenCalledTimes(1);
});
