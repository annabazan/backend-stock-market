import Redis from "ioredis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

export const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 3,
  lazyConnect: false,
});

redis.on("error", (err) => {
  console.error("Redis error:", err);
});

// ─── Key helpers ────────────────────────────────────────────────────────────

/** Hash: field = stock_name, value = quantity (string-encoded int) */
export const walletKey = (walletId: string) => `wallet:${walletId}`;

/** Hash: field = stock_name, value = quantity */
export const BANK_KEY = "bank";

/** List: each element is a JSON-serialised AuditEntry */
export const LOG_KEY = "audit_log";

/** Set of all wallet IDs that have ever been created */
export const WALLETS_SET_KEY = "wallets";
