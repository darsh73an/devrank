import {
  deliverNotifications,
  pruneNotifications,
} from "@devrank/api/notifications";
import type { PrismaClient } from "./prisma";

export function startNotificationDelivery(client: PrismaClient) {
  let current: Promise<void> | undefined;
  let nextCleanup = 0;

  async function processBatch() {
    await deliverNotifications(client);
    if (Date.now() >= nextCleanup) {
      await pruneNotifications(client);
      nextCleanup = Date.now() + 60_000;
    }
  }
  function tick() {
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
    clearInterval(timer);
    await current;
  };
}
