
import "dotenv/config";

import { Queue, Worker } from "bullmq";
import { prisma } from "../../config/database.js";
import { deliverTaskNotifications } from "../tasks/tasks.notifications.js";
import { workflows } from "../integrations/engine.js";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL is not configured");
}

const url = new URL(redisUrl);

const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  username: url.username
    ? decodeURIComponent(url.username)
    : undefined,
  password: url.password
    ? decodeURIComponent(url.password)
    : undefined,
  db: Number(url.pathname.slice(1) || 0),
  maxRetriesPerRequest: null,
  ...(url.protocol === "rediss:" ? { tls: {} } : {}),
};

const QUEUE_NAME = "worksphere-events";
const MAX_ATTEMPTS = 3;
const POLL_INTERVAL = 2000;
const LOCK_DURATION = 120000;
const CONCURRENCY = 4;

interface EventJob {
  organizationId: string;
  eventId: string;
}

// ==========================================
// BullMQ Queue
// ==========================================

const queue = new Queue<EventJob>(QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: 1000,
  },
});

const worker = new Worker<EventJob>(
  QUEUE_NAME,

  async (job) => {
    const { organizationId, eventId } = job.data;

    const now = new Date();

    const event = await prisma.outboxEvent.findFirst({
      where: {
        id: eventId,
        organizationId,
        status: "PENDING",
        publishedAt: null,
        attempts: {
          lt: MAX_ATTEMPTS,
        },
        availableAt: {
          lte: now,
        },
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lte: now } },
        ],
      },
    });

    if (!event) {
      return;
    }

    const lockUntil = new Date(
      Date.now() + LOCK_DURATION
    );

        const claimed = await prisma.outboxEvent.updateMany({
      where: {
        id: event.id,
        organizationId: event.organizationId,
        status: "PENDING",
        attempts: event.attempts,
        publishedAt: null,
        availableAt: { lte: now },
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lte: now } },
        ],
      },
      data: {
        lockedUntil: lockUntil,
        attempts: { increment: 1 },
      },
    });

    if (claimed.count !== 1) {
      return;
    }

    const attempt = event.attempts + 1;

    const ownership = {
      id: event.id,
      organizationId: event.organizationId,
      lockedUntil: lockUntil,
      attempts: attempt,
      publishedAt: null,
    };

    try {
      console.log(
        `[Worker] Processing ${event.eventType}: ${event.id}`
      );

      if (event.eventType.startsWith("TASK_")) {
        // Phase 10: Task notifications.
        await deliverTaskNotifications(
          event.organizationId,
          event.id
        );

        // Phase 11: Workflow automation.
        await workflows(
          event.organizationId,
          event.id
        );
      } else {
        throw new Error("Unsupported event type");
      }

      const completed = await prisma.outboxEvent.updateMany({
        where: ownership,
        data: {
          publishedAt: new Date(),
          lockedUntil: null,
          lastError: null,
        },
      });

      if (completed.count !== 1) {
        throw new Error("Event lease lost");
      }

      console.log(`[Worker] Completed ${event.id}`);
    } catch (error) {
      const retryDelay = 1000 * Math.pow(2, attempt - 1);

      await prisma.outboxEvent.updateMany({
        where: ownership,
        data: {
          lockedUntil: null,
          availableAt: new Date(Date.now() + retryDelay),
          lastError:
            attempt >= MAX_ATTEMPTS
              ? "Maximum processing attempts reached"
              : "Event processing failed",
        },
      });

      console.error(
        `[Worker] Event ${event.id} failed on attempt ${attempt}`
      );

      throw error;
    }
  },

  {
    connection,
    concurrency: CONCURRENCY,
    lockDuration: LOCK_DURATION,
  }
);

let polling = false;
let shuttingDown = false;

async function dispatchEvents() {
  if (polling || shuttingDown) {
    return;
  }

  polling = true;

  try {
    const now = new Date();

    const events = await prisma.outboxEvent.findMany({
      where: {
        status: "PENDING",
        publishedAt: null,
        attempts: {
          lt: MAX_ATTEMPTS,
        },
        availableAt: {
          lte: now,
        },
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lte: now } },
        ],
      },
      orderBy: {
        createdAt: "asc",
      },
      take: 100,
    });

    for (const event of events) {
      if (shuttingDown) break;

      await queue.add(
        "process-event",
        {
          organizationId: event.organizationId,
          eventId: event.id,
        },
        {
          jobId: `${event.id}-${event.attempts}`,
        }
      );
    }
  } catch (error: unknown) {
  console.error(
    "[Dispatcher] Failed to dispatch events:",
    error instanceof Error ? error.stack : String(error)
  );
} finally {
  polling = false;
}
}

worker.on("completed", (job) => {
  console.log(`[BullMQ] Completed job ${job.id}`);
});

worker.on("failed", (job) => {
  console.error(`[BullMQ] Failed job ${job?.id}`);
});

worker.on("error", () => {
  console.error("[BullMQ] Worker connection error");
});

queue.on("error", () => {
  console.error("[BullMQ] Queue connection error");
});

const timer = setInterval(() => {
  void dispatchEvents();
}, POLL_INTERVAL);

void dispatchEvents();

console.log("=================================");
console.log("WorkSphere Background Worker");
console.log(`Queue: ${QUEUE_NAME}`);
console.log(`Concurrency: ${CONCURRENCY}`);
console.log(`Maximum attempts: ${MAX_ATTEMPTS}`);
console.log(`Poll interval: ${POLL_INTERVAL}ms`);
console.log("=================================");

async function shutdown() {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  clearInterval(timer);

  console.log("[Worker] Shutting down...");

  try {
    await worker.close();

    while (polling) {
      await new Promise<void>((resolve) =>
        setTimeout(resolve, 100)
      );
    }

    await queue.close();
    await prisma.$disconnect();

    console.log("[Worker] Shutdown completed");

    process.exit(0);
  } catch {
    console.error("[Worker] Shutdown failed");

    process.exit(1);
  }
}

process.on("SIGINT", () => {
  void shutdown();
});

process.on("SIGTERM", () => {
  void shutdown();
});
