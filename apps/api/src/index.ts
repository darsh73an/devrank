import express from "express";
import { prisma } from "./db";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(express.json());
app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: "ready" });
  } catch {
    response.status(503).json({ status: "unready" });
  }
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`DevRank API listening on port ${port}`);
  });
}

export { app };
