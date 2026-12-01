# Hotel Offer Orchestrator

A Node.js (TypeScript) service that aggregates hotel offers from two mock suppliers, orchestrates parallel fetching and deduplication with **Temporal.io**, caches deduplicated offers in **Redis Sorted Sets**, and performs price-range filtering directly inside Redis.

---

## Architecture

```mermaid
flowchart LR
    Client["Client / Postman"] -->|GET /api/hotels?city=...&minPrice=...&maxPrice=...| API["Express API (src/index.ts)"]
    API -->|1. ZRANGEBYSCORE / EXISTS| Redis["Redis (Sorted Sets)"]
    API -->|2. Cache miss: execute workflow| Temporal["Temporal Server"]
    Temporal <-->|Poll & execute| Worker["Temporal Worker (src/temporal/worker.ts)"]
    Worker -->|Promise.allSettled| SupA["GET /supplierA/hotels"]
    Worker -->|Promise.allSettled| SupB["GET /supplierB/hotels"]
    API -->|3. ZADD + EXPIRE| Redis
```

### Key Design Decisions
1. **Temporal Workflow Orchestration (`hotelOrchestrationWorkflow`)**:
   - Executes `fetchSupplierAHotels` and `fetchSupplierBHotels` in parallel using `Promise.allSettled`.
   - Configured with `startToCloseTimeout: '10s'` and exponential retry policy (`maximumAttempts: 3`, `initialInterval: '500ms'`, `backoffCoefficient: 2`).
   - If one supplier fails or times out, the workflow logs a warning and gracefully returns results from the healthy supplier. If both suppliers fail, it raises a non-retryable `ApplicationFailure` so the API responds with `502 Bad Gateway`.
   - Deduplicates offers case-insensitively by hotel `name`, selecting the lower `price` when both suppliers offer the same hotel.

2. **Redis Sorted Sets & In-Redis Price Filtering**:
   - Deduplicated offers per city are stored in `hotels:city:<city>` using `ZADD` with `price` as the score and the serialized hotel JSON as the member, with a configurable TTL (`REDIS_TTL_SECONDS`, default `300s`).
   - Cities with zero results store a lightweight sentinel key `hotels:empty:<city>` so repeated queries for unknown cities also benefit from caching.
   - Price filtering (`minPrice` / `maxPrice`, defaulting to `-inf` / `+inf`) is executed directly in Redis via `ZRANGEBYSCORE`—no in-memory filtering in Node.js.

3. **Mock Suppliers & Outage Simulation**:
   - `GET /supplierA/hotels` and `GET /supplierB/hotels` support optional `?city=` filtering (case-insensitive) and seed overlapping and unique hotels for `delhi` and `mumbai`.
   - `POST /mock/supplier/:supplier/status` toggles `supplierA` or `supplierB` between `up` and `down` (and invalidates cached hotel entries so subsequent requests immediately exercise the outage workflow). You can also send the `x-simulate-failure: true` header on supplier requests.

4. **Health Check & Structured Logging**:
   - `GET /health` actively probes Supplier A, Supplier B, Redis (`PING`), and Temporal (`getSystemInfo`), returning `200 OK` when all four are healthy or `503 Service Unavailable` when any component is degraded.
   - Structured JSON logging via `pino` across HTTP requests, Temporal activities, workflows, and Redis operations.

---

## Project Structure

```text
.
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tsconfig.json
├── postman_collection.json
├── .env.example
└── src
    ├── api
    │   ├── healthRouter.ts
    │   └── hotelsRouter.ts
    ├── services
    │   └── redis
    │       ├── hotelCacheService.ts
    │       └── redisClient.ts
    ├── suppliers
    │   ├── mockData.ts
    │   ├── supplierRouter.ts
    │   └── supplierState.ts
    ├── temporal
    │   ├── activities
    │   │   └── hotelActivities.ts
    │   ├── workflows
    │   │   ├── deduplicate.ts
    │   │   └── hotelOrchestrationWorkflow.ts
    │   ├── client.ts
    │   └── worker.ts
    ├── utils
    │   ├── config.ts
    │   ├── errors.ts
    │   ├── logger.ts
    │   └── types.ts
    ├── tests
    │   └── ...
    ├── app.ts
    └── index.ts
```

---

## Environment Variables

Copy `.env.example` to `.env` for local development:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Express HTTP server port |
| `NODE_ENV` | `development` | `development` enables `pino-pretty` logs; `production` emits JSON logs |
| `LOG_LEVEL` | `info` | Pino log level (`debug`, `info`, `warn`, `error`) |
| `REDIS_HOST` | `localhost` | Redis hostname |
| `REDIS_PORT` | `6379` | Redis port |
| `REDIS_PASSWORD` | _(empty)_ | Optional Redis password |
| `REDIS_TTL_SECONDS` | `300` | Cache TTL in seconds for city Sorted Sets |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal gRPC server address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-offer-queue` | Temporal task queue name |
| `SUPPLIER_BASE_URL` | `http://localhost:3000` | Base URL used by activities and health probes (`http://api:3000` in Docker) |
| `SUPPLIER_TIMEOUT_MS` | `5000` | HTTP timeout per supplier call in milliseconds |
| `SUPPLIER_A_DOWN` | `false` | Initial simulated outage state for Supplier A |
| `SUPPLIER_B_DOWN` | `false` | Initial simulated outage state for Supplier B |

---

## Running with Docker Compose (Recommended)

Start **PostgreSQL**, **Temporal Server**, **Temporal UI**, **Redis**, the **Express API**, and the **Temporal Worker** together:

```bash
docker compose up --build
```

Once started:
- **API Base URL**: `http://localhost:3000`
- **Health Check**: `http://localhost:3000/health`
- **Temporal Web UI**: `http://localhost:8088` (override with `TEMPORAL_UI_PORT`)

To stop and remove containers:

```bash
docker compose down
```

---

## Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Start Redis and Temporal locally** (for example, using Docker for backing services only):
   ```bash
   docker compose up -d postgresql temporal temporal-ui redis
   ```
3. **Create `.env`**:
   ```bash
   cp .env.example .env
   ```
4. **Run the API and Temporal Worker** (in two terminals):
   ```bash
   npm run dev
   ```
   ```bash
   npm run dev:worker
   ```
5. **Build & Run Unit Tests**:
   ```bash
   npm run build
   npm test
   ```

---

## API Reference

### `GET /api/hotels`
Query parameters:
- `city` (required): City name (case-insensitive, e.g., `delhi`, `mumbai`).
- `minPrice` (optional): Non-negative number.
- `maxPrice` (optional): Non-negative number (`>= minPrice`).
- `refresh` (optional): Set to `true` to bypass Redis cache and force a fresh Temporal workflow execution.

Example response (`GET /api/hotels?city=delhi&minPrice=5000&maxPrice=6000`):
```json
[
  {
    "name": "Holtin",
    "price": 5340,
    "supplier": "Supplier B",
    "commissionPct": 20
  },
  {
    "name": "Leela Ambience",
    "price": 5500,
    "supplier": "Supplier A",
    "commissionPct": 11
  },
  {
    "name": "Radison",
    "price": 5900,
    "supplier": "Supplier A",
    "commissionPct": 13
  }
]
```

### `GET /health`
Probes Supplier A, Supplier B, Redis, and Temporal:
- `200 OK` when all components are `up`
- `503 Service Unavailable` when any component is `down`

### Mock Supplier & Simulation Endpoints
- `GET /supplierA/hotels?city=<city>`
- `GET /supplierB/hotels?city=<city>`
- `GET /mock/supplier/status`
- `POST /mock/supplier/:supplier/status` with body `{ "down": true }` or `{ "down": false }`

---

## Testing with Postman

1. Open Postman and click **Import**.
2. Select [`postman_collection.json`](./postman_collection.json) from the repository root.
3. Ensure `baseUrl` is set to `http://localhost:3000`.
4. Run the requests in order (or use **Collection Runner**):
   1. **Valid City with Overlapping Hotels (Delhi)** (`GET /api/hotels?city=delhi`)
   2. **Price-Filtered Query (Delhi 5000-6000)** (`GET /api/hotels?city=delhi&minPrice=5000&maxPrice=6000`)
   3. **City with No Results (Unknown)** (`GET /api/hotels?city=unknown`)
   4. **Health Check** (`GET /health`)
   5. **Simulated Single-Supplier Outage Scenario** (toggles Supplier A down, verifies `503` on `/health`, verifies `/api/hotels?city=delhi` falls back to Supplier B, and restores Supplier A)
