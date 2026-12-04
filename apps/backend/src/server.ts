import express from "express";
import "dotenv/config";

import express from "express";
import cors from "cors";
import helmet from "helmet";

import { prisma } from "./config/database.js";
import { redis } from "./config/redis.js";

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(helmet());

app.use(
  cors({
    origin:
      process.env.FRONTEND_URL ||
      "http://localhost:3000",
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));

// Liveness endpoint
app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "worksphere-api",
    timestamp: new Date().toISOString(),
  });
});

// Readiness endpoint
app.get("/ready", async (_req, res) => {
  const [database, cache] = await Promise.allSettled([
    prisma.$queryRaw`SELECT 1`,
    redis.ping(),
  ]);

  const databaseReady =
    database.status === "fulfilled";

  const redisReady =
    cache.status === "fulfilled" &&
    cache.value === "PONG";

  const ready = databaseReady && redisReady;

  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",

    services: {
      database: databaseReady
        ? "connected"
        : "unavailable",

      redis: redisReady
        ? "connected"
        : "unavailable",
    },
  });
});

app.get("/api/v1", (_req, res) => {
  res.json({
    success: true,
    message: "Welcome to WorkSphere API",
  });
});

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Graceful shutdown
let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log("Shutting down server...");

  const timeout = setTimeout(() => {
    process.exit(1);
  }, 10000);

  timeout.unref();

  server.close(async () => {
    await Promise.allSettled([
      prisma.$disconnect(),
      redis.quit(),
    ]);

    clearTimeout(timeout);
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);