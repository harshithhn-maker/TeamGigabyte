# Dunder Mifflin Supply Chain Command Center

An integrated real-time supply chain tracking, smart warehouse monitoring, supplier governance, sustainability (UN SDG 9/12/13), route optimization, and agentic AI platform (**Path 4 · CP1–CP4**), built with zero external runtime dependencies using Node.js (`node:http`, `node:sqlite`, `node:test`), Server-Sent Events (SSE), Tailwind CSS, and Leaflet.

---

## Architecture & Checkpoint Overview

The dashboard includes a **Checkpoint View Switcher** (`All Views`, `CP1`, `CP2`, `CP3`, `CP4`) so operators or judges can inspect each stage individually without interrupting live 3-second SSE telemetry.

### CP1 — Real-Time Shipment Tracker & Heartbeat Watchdog
- **Dual-Mode Karnataka Network Map (`js/map.js`)**: Switch seamlessly between keyless OpenStreetMap (Leaflet with CARTO mirror fallback) and an interactive Topology SVG across 5 hubs:
  - **Central Warehouse (Bengaluru)** (`BLR-WH`)
  - **Mysuru** (`MYS`)
  - **Mangaluru** (`IXE`)
  - **Hubballi** (`HBX`)
  - **Kalaburagi** (`KLB`)
- **Live SSE Telemetry (`server.js`, `js/telemetry.js`)**:
  - 3-second server simulation loop streamed via `/api/stream`.
  - Single-leader tab election using `navigator.locks` + `BroadcastChannel` (`dm_telemetry`) to prevent browser HTTP/1.1 6-socket saturation, with automatic local browser fallback if the server is offline.
  - **12-second GPS Heartbeat Watchdog (`DM.HEARTBEAT_TIMEOUT_MS`)**: Automatically flags silent shipments as `Missing Anomaly` and emits high-priority alerts.
- **Interactive Tracking & Safeguards**:
  - Live Tracking Drawer with covered-vs-remaining route map, GPS fix, speed, compass heading, and breadcrumb timeline.
  - Track-by-ID search, status filter pills, `Inject Disruption`, `Ping GPS`, `Reroute`, `Deliver`, and a `Delivered` immutability lock enforced at both UI and SQLite API levels.

### CP2 — Smart Inventory, Restock Planner & 3NF SQLite
- **Normalized 3NF SQLite Persistence (`db.js`)**:
  - Uses Node's built-in `node:sqlite` (`DatabaseSync`) in **WAL mode** with foreign keys and synchronous `BEGIN IMMEDIATE` / `SAVEPOINT` ACID transactions across 10 tables:
    `branches`, `products`, `transport_modes`, `branch_inventory`, `shipments`, `shipment_items`, `suppliers`, `usage_logs`, `audit_events`, and `tracking_history` (plus `app_meta`).
  - Automatically migrates legacy paper-only and flat CP2 `shipments.db` schemas to 3NF with zero data loss and passes `PRAGMA foreign_key_check`.
  - Includes Vercel serverless `/tmp/shipments.db` resolution when `VERCEL` is set.
- **Restock & Daily Usage Planner (`js/state.js`, `db.js`)**:
  - Computes `daysUntilRunout` and `runOutDate` from `stockOnHand / avgDailyUsage`, sorting items by earliest run-out.
  - Calculates Lead + Safety buffer targets (`suggestedOrderQty`) and surfaces one-click **`Order N`** or **`Speed Up`** actions.
  - **Audit-Safe Burn Logging**: Daily usage logs update rolling `avgDailyUsage` without double-deducting `Stock on Hand`.
- **Dedicated Per-Branch Dashboards**: Inspect stock vs. capacity, estimated days left, daily burn rate, incoming freight, SKU guardrails, usage logs, and branch audit trails.
- **6-Category Product Catalog**: Defaults to `Paper & Office Supplies` (`A4 Standard Reams`, `Letter Gloss Reams`, `Cardstock Pro Reams`, `Recycled Eco Reams`) while supporting Electronics, Household Appliances, Furniture, Kitchenware, and Clothing.

### CP3 — Supplier Scorecard, Multi-Modal Pooling & UN SDGs
- **Supplier Performance & Reliability Scorecard (`js/config.js`, `js/ui.js`)**:
  - Tracks `Dunder Fleet Express`, `Deccan Paper Haulers`, `Malnad Freight Co.`, and `Kaveri Logistics` across total shipments, on-time %, average delay hours, and missing anomalies.
  - Classifies carriers into **Trusted (`>= 85`)**, **Watchlist (`60–84`)**, and **Critical Risk (`< 60`)**, surfacing a **Recommended Backup Vendor** banner when a carrier enters Critical Risk.
- **Multi-Modal Transport & Same-Corridor Pooling**:
  - Supports 5 capacity-enforced transport modes (`air`, `van`, `medium_truck`, `heavy_truck`, `rail`) with distinct speeds, per-km costs, and `kg CO₂e/t·km` emission factors.
  - **Pool Order (`POST /api/shipments/:id/pool`)**: Consolidates new orders onto existing active shipments on the same `origin -> dest` corridor (`progress < 0.65` with spare capacity), appending a line item to `shipment_items`, crediting `45%` incremental CO₂e savings, and logging a `pool_join` audit event.
- **Live UN SDG 9, 12 & 13 Tracking + Clickable Calculation Modals**:
  - **SDG 9 (Resilience %)**: Weighted regional fulfillment score (`1.0` on-time/delivered, `0.75` delayed/overdue, `0.20` missing anomaly).
  - **SDG 12 (Reams Saved)**: Baseline + delivered rebalancing units, paired with pre-order Lead + Safety buffer excess warnings.
  - **SDG 13 (CO₂ Saved)**: Itemized emissions ledger reconciling reroutes (`+18 kg`), corridor pools, rail modal shifts, and baseline savings—plus a non-mandatory Carbon Alert that logs `override_carbon` when bypassed.

### CP4 — Smart Warehouse, `NETWORK_EDGES` Optimizer & Agentic AI
- **Operational Policy Constraints (`policies.yaml`, `/api/policies`)**:
  - Configures `priority` (`carbon` | `cost` | `speed`), `max_budget_per_transfer`, `carbon_cap_kg`, `auto_flag_heartbeat`, `prefer_pooling`, `critical_vendor_guardrail`, `auto_simulate_usage`, corridor penalty multipliers (`3.0x` delayed, `4.5x` missing), `alert_cooldown_ms` (`45000`), and `low_capacity_threshold_pct` (`35%`).
- **Smart Warehouse Inventory Monitor & Surplus-Safe Rebalance**:
  - `evaluateInventoryAlertsTx` runs on each server tick with cooldown deduplication using the same single-source predicate as the Restock Planner (`DM.getActionNeededRestockItems`).
  - `DM.pickBestSurplusOrigin` selects donor branches strictly above their own safety buffer and dispatches via a `Trusted` carrier (`POST /api/warehouse/rebalance`).
- **Deterministic `NETWORK_EDGES` Route Optimizer (`DM.findShortestGraphPath`, `DM.optimizeRoute`)**:
  - Runs Dijkstra shortest-path routing across the 8 Karnataka `NETWORK_EDGES`, penalizing `Delayed` (`3.0x`) and `Missing Anomaly` (`4.5x`) corridors (for example, bypassing a disrupted edge via Mysuru) and selecting policy-compliant transport modes (`POST /api/shipments/:id/apply-route`).
- **Agentic AI Memo-to-Action Console (`POST /memo`, `POST /api/memo`)**:
  - 3-tier execution pipeline: **Gemini (`gemini-2.5-flash`)** primary (when `GEMINI_API_KEY` is set) -> **Groq (`llama-3.3-70b-versatile`)** fallback (when `GROQ_API_KEY` is set) -> **Deterministic Offline Replay** (`DM.interpretMemoOffline`).
  - Translates natural-language operational memos into constraint-checked, atomic SQLite transactions (`apply_route`, `rebalance`, or `policy`) and returns a structured decision card (`thought`, `action_taken`, `affected_branches`, `sdg_delta`, `trace`).

---

## Prerequisites

- **Node.js `>= 20.0.0`** (with built-in `node:sqlite`, available in Node 22.5+ / Node 20+ builds with SQLite support). No third-party `npm` dependencies are required.
- Optional environment variables:
  - `PORT` — HTTP server port (defaults to `3000`).
  - `GEMINI_API_KEY` — Enables Gemini 2.5 Flash for `/memo` agent reasoning.
  - `GROQ_API_KEY` — Enables Groq Llama 3.3 70B fallback for `/memo`.

---

## Getting Started

1. Navigate to the project directory:
   ```bash
   cd Gigabyte
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in your browser.
4. Run the automated test suite:
   ```bash
   npm test
   ```

---

## Project Structure

```text
Gigabyte/
├── css/
│   └── styles.css            # Custom dark-theme styles, animations, and responsive layout
├── js/
│   ├── config.js             # Karnataka topology, modes, SDG math, scorecard, Dijkstra & policy helpers
│   ├── state.js              # Shared state, simulation step, pooling, and restock logic
│   ├── telemetry.js          # Single-leader SSE transport, BroadcastChannel sync, and local fallback
│   ├── map.js                # Leaflet OSM map, Topology SVG, route previews, and inspectors
│   ├── ui.js                 # KPI cards, tables, scorecard, branch dashboards, CP4 console, and modals
│   └── main.js               # App boot, form/modal bindings, and 3s UI refresh loop
├── tests/
│   └── telemetry.test.js     # Unit, DB migration, SSE, CP3 scorecard, and CP4 optimizer tests
├── db.js                     # 3NF SQLite schema, auto-migration, and synchronous ACID transactions
├── index.html                # Integrated CP1–CP4 Command Center dashboard
├── package.json              # Scripts (start, test) and Node engine metadata
├── policies.yaml             # Default CP4 operational policy constraints
└── server.js                 # HTTP server, static asset serving, SSE stream, REST API, and /memo agent
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server health, connected SSE client count, and simulation state |
| `GET` | `/api/state` | Full synchronized state snapshot (shipments, restock, suppliers, policies, alerts, SDGs) |
| `GET` | `/api/suppliers` | Supplier reliability scorecard and Critical Risk backup recommendation |
| `GET` | `/api/stream` | Server-Sent Events stream (`snapshot` and `tick` events) |
| `POST` | `/api/shipments` | Dispatch a new shipment (with stock, capacity, and optional `sdgOverrideFlag`) |
| `POST` | `/api/shipments/:id/pool` | Consolidate an order onto an active same-corridor shipment |
| `POST` | `/api/shipments/:id/status` | Manually update a shipment's status and optional city node |
| `POST` | `/api/shipments/:id/action` | Trigger an action (`ping`, `delay`, `drop_heartbeat`, `missing`, `reroute`, `deliver`) |
| `POST` | `/api/shipments/:id/apply-route` | Apply and persist an optimized `NETWORK_EDGES` route plan to a shipment |
| `POST` | `/api/restock` | Add or update a branch/SKU stock count, lead time, and safety days |
| `POST` | `/api/restock/usage` | Log daily usage quantity for burn-rate and run-out forecasting |
| `POST` | `/api/disruption` | Inject a random disruption (`delay`, `drop_heartbeat`, or `missing`) |
| `POST` | `/api/sim/toggle` | Pause or resume the live telemetry simulation |
| `POST` | `/api/logs/clear` | Clear the telemetry event log |
| `POST` | `/api/policies` | Update CP4 operational constraints (priority, budget, CO₂ cap, guardrails) |
| `POST` | `/api/warehouse/rebalance` | Dispatch a surplus-safe auto-rebalance shipment for an active warehouse alert |
| `POST` | `/memo` · `/api/memo` | Execute an operational memo through the Gemini -> Groq -> Offline Replay agent |
| `POST` | `/api/reset` | Reset shipments, branch stock, policies, and SQLite DB to baseline |

---

## Scripts

- `npm start` — Starts `node server.js`
- `npm test` — Runs `node --test tests/telemetry.test.js`
