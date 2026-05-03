import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { redis, walletKey, BANK_KEY, LOG_KEY, WALLETS_SET_KEY } from "./redis";
import {
  TradeBody,
  SetBankBody,
  AuditEntry,
  StockEntry,
} from "./types";

// ─── Helpers ────────────────────────────────────────────────────────────────

async function appendLog(entry: AuditEntry): Promise<void> {
  await redis.rpush(LOG_KEY, JSON.stringify(entry));
}

function hashToStocks(hash: Record<string, string>): StockEntry[] {
  return Object.entries(hash).map(([name, qty]) => ({
    name,
    quantity: parseInt(qty, 10),
  }));
}

// ─── Routes ─────────────────────────────────────────────────────────────────

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /wallets/:wallet_id/stocks/:stock_name
   * Buy or sell a single unit of a stock.
   */
  app.post<{
    Params: { wallet_id: string; stock_name: string };
    Body: TradeBody;
  }>(
    "/wallets/:wallet_id/stocks/:stock_name",
    {
      schema: {
        body: {
          type: "object",
          required: ["type"],
          properties: {
            type: { type: "string", enum: ["buy", "sell"] },
          },
        },
      },
    },
    async (req, reply) => {
      const { wallet_id, stock_name } = req.params;
      const { type } = req.body;

      // Check stock exists in bank (bank must have had it initialised via POST /stocks)
      const bankQtyStr = await redis.hget(BANK_KEY, stock_name);
      if (bankQtyStr === null) {
        return reply.status(404).send({ error: `Stock '${stock_name}' does not exist` });
      }

      const wKey = walletKey(wallet_id);

      if (type === "buy") {
        const bankQty = parseInt(bankQtyStr, 10);
        if (bankQty < 1) {
          return reply.status(400).send({ error: "No stock available in bank" });
        }

        // Atomic update via pipeline: decrement bank, increment wallet
        await redis
          .pipeline()
          .hincrby(BANK_KEY, stock_name, -1)
          .hincrby(wKey, stock_name, 1)
          .sadd(WALLETS_SET_KEY, wallet_id)
          .exec();

        await appendLog({ type: "buy", wallet_id, stock_name });
        return reply.status(200).send();
      }

      // sell
      const walletQtyStr = await redis.hget(wKey, stock_name);
      const walletQty = walletQtyStr ? parseInt(walletQtyStr, 10) : 0;

      if (walletQty < 1) {
        return reply.status(400).send({ error: "No stock available in wallet" });
      }

      await redis
        .pipeline()
        .hincrby(wKey, stock_name, -1)
        .hincrby(BANK_KEY, stock_name, 1)
        .sadd(WALLETS_SET_KEY, wallet_id)
        .exec();

      await appendLog({ type: "sell", wallet_id, stock_name });
      return reply.status(200).send();
    }
  );

  /**
   * GET /wallets/:wallet_id
   * Returns all stocks owned by the wallet.
   */
  app.get<{ Params: { wallet_id: string } }>(
    "/wallets/:wallet_id",
    async (req, reply) => {
      const { wallet_id } = req.params;
      const hash = await redis.hgetall(walletKey(wallet_id));
      const stocks = hashToStocks(hash || {});
      return reply.status(200).send({ id: wallet_id, stocks });
    }
  );

  /**
   * GET /wallets/:wallet_id/stocks/:stock_name
   * Returns quantity of a specific stock in a wallet.
   */
  app.get<{ Params: { wallet_id: string; stock_name: string } }>(
    "/wallets/:wallet_id/stocks/:stock_name",
    async (req, reply) => {
      const { wallet_id, stock_name } = req.params;
      const qtyStr = await redis.hget(walletKey(wallet_id), stock_name);
      const qty = qtyStr ? parseInt(qtyStr, 10) : 0;
      return reply.status(200).send(qty);
    }
  );

  /**
   * GET /stocks
   * Returns current bank state.
   */
  app.get("/stocks", async (_req, reply) => {
    const hash = await redis.hgetall(BANK_KEY);
    const stocks = hashToStocks(hash || {});
    return reply.status(200).send({ stocks });
  });

  /**
   * POST /stocks
   * Sets (overwrites) the bank state.
   */
  app.post<{ Body: SetBankBody }>(
    "/stocks",
    {
      schema: {
        body: {
          type: "object",
          required: ["stocks"],
          properties: {
            stocks: {
              type: "array",
              items: {
                type: "object",
                required: ["name", "quantity"],
                properties: {
                  name: { type: "string" },
                  quantity: { type: "integer", minimum: 0 },
                },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { stocks } = req.body;

      // Replace entire bank hash atomically
      const pipeline = redis.pipeline();
      pipeline.del(BANK_KEY);
      if (stocks.length > 0) {
        const args: string[] = [];
        for (const s of stocks) {
          args.push(s.name, String(s.quantity));
        }
        pipeline.hset(BANK_KEY, ...args);
      }
      await pipeline.exec();

      return reply.status(200).send();
    }
  );

  /**
   * GET /log
   * Returns entire audit log.
   */
  app.get("/log", async (_req, reply) => {
    const raw = await redis.lrange(LOG_KEY, 0, -1);
    const log: AuditEntry[] = raw.map((r) => JSON.parse(r));
    return reply.status(200).send({ log });
  });

  /**
   * POST /chaos
   * Kills this instance.
   */
  app.post("/chaos", async (_req, reply) => {
    reply.status(200).send({ message: "Instance terminating" });
    // Give the response a moment to flush before exiting
    setTimeout(() => {
      console.warn("POST /chaos received — terminating instance");
      process.exit(1);
    }, 50);
  });
}
