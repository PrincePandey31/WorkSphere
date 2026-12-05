
import "dotenv/config";

import { app } from "./app.js";
import { prisma } from "./config/database.js";
import { redis } from "./config/redis.js";

const PORT = Number(process.env.PORT || 5000);

// Start HTTP server
const server = app.listen(PORT, () => {
  console.log("=================================");
  console.log("WorkSphere Backend is running");
  console.log(`Server: http://localhost:${PORT}`);
  console.log(`API: http://localhost:${PORT}/api/v1`);
  console.log(`Health: http://localhost:${PORT}/health`);
  console.log(`Readiness: http://localhost:${PORT}/ready`);
  console.log("=================================");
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

    console.log("Server shutdown completed");

    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
