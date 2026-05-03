# Stock Market Simulator

A simplified stock market REST API built with **TypeScript**, **Fastify**, **Redis**, and **Docker Compose**.

---

### High Availability

- **3 independent app instances** run behind an Nginx round-robin load balancer.
- `POST /chaos` kills the instance that serves that specific request; the other two remain healthy.
- Docker Compose `restart: always` automatically respawns the killed instance within seconds.
- Nginx marks a backend as failed after 3 consecutive errors and stops routing to it until it recovers (`max_fails=3 fail_timeout=10s`).

### Shared State

All state (wallets, bank, audit log) lives in **Redis**, so every instance sees the same data. Redis is configured with append-only persistence (`appendonly yes`) so state survives restarts.

### Technology Choices

| Layer | Choice | Reason |
|---|---|---|
| Runtime | Node.js 20 LTS | Stable, cross-platform, matches spec |
| Language | TypeScript | Type-safety, better tooling |
| Framework | Fastify | Fastest Node.js HTTP framework, built-in schema validation |
| State | Redis 7 | Atomic hash ops, low latency, persistence |
| Proxy | Nginx | Battle-tested HA load balancer |
| Container | Docker + Compose | One-command startup, cross-platform, multi-arch |

---

## Prerequisites

- **Docker** (with Compose v2) — `docker compose version`
- No other runtime required; everything else runs inside containers.

---

## How to start

### Linux / macOS

```bash
chmod +x start.sh
./start.sh 8080          # or any port you prefer
```

### Windows

```bat
start.bat 8080
```

Both scripts build the Docker image, start all services, and expose the API at `http://localhost:<PORT>`.

### Stop

```bash
docker compose down          # stop and remove containers (keeps Redis data)
docker compose down -v       # also wipe Redis data volume
```

---

## API Reference

All endpoints are available at `http://localhost:<PORT>`.

### `POST /wallets/{wallet_id}/stocks/{stock_name}`

Buy or sell **one unit** of a stock.

**Body**
```json
{ "type": "buy" }
```
or
```json
{ "type": "sell" }
```

**Rules**
- If the stock has never been added to the bank → `404`
- `buy` when bank has 0 units → `400`
- `sell` when wallet has 0 units → `400`
- Wallet is created automatically on first operation → `200`
- Each successful operation updates the bank accordingly.

---

### `GET /wallets/{wallet_id}`

Returns all stocks owned by a wallet.

```json
{
  "id": "alice",
  "stocks": [
    { "name": "AAPL", "quantity": 3 },
    { "name": "GOOG", "quantity": 1 }
  ]
}
```

---

### `GET /wallets/{wallet_id}/stocks/{stock_name}`

Returns a single integer — the quantity of a specific stock in the wallet.

```
3
```

---

### `GET /stocks`

Returns the current bank inventory.

```json
{
  "stocks": [
    { "name": "AAPL", "quantity": 97 },
    { "name": "GOOG", "quantity": 99 }
  ]
}
```

---

### `POST /stocks`

**Sets** (overwrites) the entire bank inventory. Use this to initialise stocks.

**Body**
```json
{
  "stocks": [
    { "name": "AAPL", "quantity": 100 },
    { "name": "GOOG", "quantity": 100 }
  ]
}
```

Returns `200` on success.

---

### `GET /log`

Returns the full audit log of all successful wallet operations (bank operations excluded).

```json
{
  "log": [
    { "type": "buy",  "wallet_id": "alice", "stock_name": "AAPL" },
    { "type": "sell", "wallet_id": "alice", "stock_name": "AAPL" }
  ]
}
```

---

### `POST /chaos`

Immediately terminates the instance that served this request. The other two instances continue serving traffic; Docker Compose restarts the dead one automatically.

---

### `GET /health`

Internal health check (used by Docker). Returns `200 {"status":"ok"}` when Redis is reachable.

---

## Example Walkthrough

```bash
# 1. Seed the bank
curl -X POST http://localhost:8080/stocks \
  -H "Content-Type: application/json" \
  -d '{"stocks":[{"name":"AAPL","quantity":100},{"name":"GOOG","quantity":50}]}'

# 2. Alice buys 2 AAPL
curl -X POST http://localhost:8080/wallets/alice/stocks/AAPL \
  -H "Content-Type: application/json" -d '{"type":"buy"}'
curl -X POST http://localhost:8080/wallets/alice/stocks/AAPL \
  -H "Content-Type: application/json" -d '{"type":"buy"}'

# 3. Check Alice's wallet
curl http://localhost:8080/wallets/alice

# 4. Check bank (AAPL should be 98)
curl http://localhost:8080/stocks

# 5. Alice sells 1 AAPL
curl -X POST http://localhost:8080/wallets/alice/stocks/AAPL \
  -H "Content-Type: application/json" -d '{"type":"sell"}'

# 6. View audit log
curl http://localhost:8080/log

# 7. Test chaos (one instance dies, others keep serving)
curl -X POST http://localhost:8080/chaos
curl http://localhost:8080/stocks   # still works
```

---

## Design Decisions

- **Redis hashes** store wallet and bank data: `O(1)` field access, atomic `HINCRBY` prevents race conditions between concurrent buy/sell operations on the same stock.
- **Redis list** (`RPUSH` / `LRANGE`) stores the audit log, preserving insertion order with O(1) append.
- **Fastify schema validation** rejects malformed request bodies before they hit business logic.
- **Non-root Docker user** reduces attack surface.
- **Multi-stage Dockerfile** keeps the production image lean (no dev dependencies or TypeScript compiler).
- **`restart: always`** in Compose ensures chaos-killed instances recover automatically.
