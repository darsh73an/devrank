import { deploymentIssues } from "@devrank/contracts";
import { announceWorkerCapabilities } from "@devrank/api/collection";
import {
  authorizedLeetCodeFromEnv,
  leetCodeAvailability,
} from "./collection/leetCodeTransport";
import { createWorkerDatabaseClient, pool } from "@devrank/api/db";
import Redis from "ioredis";
import { createCodeAnalysis } from "./code-analysis/review";
import { configFromEnv } from "./collection/config";
import {
  createCollectionQueue,
  startCollectionWorker,
} from "./collection/queue";
import { startNotificationDelivery } from "./notifications";
import { createOpenAIFeedback } from "./scoring/openAIFeedback";

async function main() {
  const missing = deploymentIssues("worker", process.env);
  if (process.env.NODE_ENV === "production" && missing.length) {
    console.error("Missing or invalid worker settings", missing);
    process.exitCode = 1;
    return;
  }
  const config = configFromEnv();
  const authorizedLeetCode = authorizedLeetCodeFromEnv();

  const url = process.env.REDIS_URL ?? "redis://127.0.0.1:56379";
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  const control = new Redis(url, {
    maxRetriesPerRequest: 1,
    commandTimeout: Math.max(
      100,
      Math.min(5_000, Math.floor(config.lockMs / 3)),
    ),
  });
  const cache = new Redis(process.env.COLLECTION_CACHE_REDIS_URL || url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    connectTimeout: 500,
    commandTimeout: 250,
  });
  const onRedisError = () =>
    console.error("Collection Redis connection error.");
  connection.on("error", onRedisError);
  control.on("error", onRedisError);
  cache.on("error", () => {});

  const client = createWorkerDatabaseClient();
  pool.on("error", () =>
    console.error("Collection database connection error."),
  );
  const queue = createCollectionQueue(control, config);
  queue.on("error", onRedisError);
  const runtime = startCollectionWorker({
    client,
    queue,
    connection,
    control,
    cacheRedis: cache,
    config,
    transports: { authorizedLeetCode },
    openAI: createOpenAIFeedback(),
    codeAnalysis: createCodeAnalysis(),
    onError: (code) => console.error(`Collection worker: ${code}.`),
  });
  const closeNotifications = startNotificationDelivery(client);
  let stopAnnouncing: (() => Promise<void>) | undefined;
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    try {
      await Promise.all([runtime.close(), closeNotifications()]);
      await queue.close();
      await stopAnnouncing?.();
    } finally {
      connection.disconnect();
      control.disconnect();
      cache.disconnect();
      await client.$disconnect();
      await pool.end();
    }
  }

  const stop = () => {
    void shutdown().catch(() => {
      console.error("Collection worker shutdown failed.");
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await client.$queryRaw`SELECT 1`;
    await runtime.worker.waitUntilReady();
    if (!closing) {
      stopAnnouncing = announceWorkerCapabilities(
        control,
        leetCodeAvailability(authorizedLeetCode),
      );
      console.log("Collection worker ready.");
    }
  } catch {
    await shutdown();
    throw new Error("Collection worker could not start");
  }
}

void main().catch(() => {
  console.error("Collection worker could not start.");
  process.exitCode = 1;
});
