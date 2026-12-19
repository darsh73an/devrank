import {
  deliverNotificationBatch,
  notificationBatchSize,
  notificationBacklog,
  pruneNotifications,
} from "@devrank/api/notifications";
import { setImmediate } from "node:timers/promises";
import type { PrismaClient } from "./prisma";

export async function drainNotifications(
  client: PrismaClient,
  stopped = () => false,
) {
  const deadline = performance.now() + 2000;
  const total = {
    batches: 0,
    claimed: 0,
    recovered: 0,
    retries: 0,
    failures: 0,
  };
  while (!stopped() && total.batches < 5 && performance.now() < deadline) {
    const batch = await deliverNotificationBatch(client);
    total.batches++;
    total.claimed += batch.claimed;
    total.recovered += batch.recovered;
    total.retries += batch.retries;
    total.failures += batch.failures;
    if (Math.max(batch.claimed, batch.recovered) < notificationBatchSize) break;
    await setImmediate();
  }
  return total;
}

export function startNotificationDelivery(client: PrismaClient) {
  let current: Promise<void> | undefined;
  let nextCleanup = 0;
  let stopped = false;

  async function processBatch() {
    const totals = await drainNotifications(client, () => stopped);
    if (stopped) return;
    if (totals.claimed || totals.recovered || Date.now() >= nextCleanup) {
      console.info({
        event: "notification_delivery",
        ...totals,
        ...(await notificationBacklog(client)),
      });
    }
    if (!stopped && Date.now() >= nextCleanup) {
      await pruneNotifications(client);
      nextCleanup = Date.now() + 60_000;
    }
  }
  function tick() {
    if (stopped) return;
    current ??= processBatch()
      .catch(() => console.error("Notification processing unavailable."))
      .finally(() => {
        current = undefined;
      });
  }

  tick();
  const timer = setInterval(tick, 10_000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await current;
  };
}
