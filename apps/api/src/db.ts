import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import path from "node:path";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const globalForPrisma = globalThis as unknown as {
  pool?: Pool;
  prisma?: PrismaClient;
};

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://devrank:devrank@localhost:5432/devrank?schema=public";

if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL?.trim())
  throw new Error("DATABASE_URL is required in production");

export const pool =
  globalForPrisma.pool ??
  new Pool({
    connectionString,
    connectionTimeoutMillis: 5_000,
  });

const adapter = new PrismaPg(pool);

/** Use the shared database connection without logging queries or database errors. */
export function createWorkerDatabaseClient() {
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.pool = pool;
  globalForPrisma.prisma = prisma;
}
