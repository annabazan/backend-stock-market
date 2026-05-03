import Fastify from "fastify";
import { registerRoutes } from "./routes";
import { redis } from "./redis";

const PORT = parseInt(process.env.PORT || "3000", 10);
const HOST = "0.0.0.0";

async function main() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || "info",
      transport:
        process.env.NODE_ENV !== "production"
          ? { target: "pino-pretty" }
          : undefined,
    },
  });

  // Health check (used by Nginx upstream health checks)
  app.get("/health", async (_req, reply) => {
    try {
      await redis.ping();
      return reply.status(200).send({ status: "ok" });
    } catch {
      return reply.status(503).send({ status: "redis_unavailable" });
    }
  });

  await registerRoutes(app);

  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`Instance listening on ${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
