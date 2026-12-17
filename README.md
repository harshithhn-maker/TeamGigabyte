# Dunder Mifflin Supply Chain Command Center

A real-time supply chain tracking, telemetry, and branch restock dashboard built with Node.js, SQLite (`node:sqlite`), Server-Sent Events (SSE), Tailwind CSS, and Leaflet.

## Features

- **Live Karnataka Network Map (`JS/map.js`)**: Switch between a live OpenStreetMap view (Leaflet) and an interactive Topology SVG across 5 locations:
  - Central Warehouse (Bengaluru) (`BLR-WH`)
  - Mysuru (`MYS`)
  - Mangaluru (`IXE`)
  - Hubballi (`HBX`)
  - Kalaburagi (`KLB`)
- **Real-Time Telemetry (`server.js`, `JS/telemetry.js`)**:
  - 3-second server simulation tick streamed over SSE (`/api/stream`).
  - Single-leader tab election via `navigator.locks` + `BroadcastChannel` (`dm_telemetry`), with automatic local fallback if the server is unreachable.
  - 12-second GPS heartbeat watchdog (`DM.HEARTBEAT_TIMEOUT_MS`) that flags silent shipments as `Missing Anomaly`.
- **Shipment Lifecycle & Tracking**:
  - Dispatch new shipments with live route preview and branch stock validation.
  - Update shipment statuses (`Dispatched`, `In Transit`, `Out for Delivery`, `Delayed`, `Missing Anomaly`, `Rerouted`, `Delivered`) or trigger actions (`ping`, `delay`, `drop_heartbeat`, `missing`, `reroute`, `deliver`).
  - Inspect individual shipment GPS coordinates, speed, heading, and breadcrumb history in the tracking drawer.
- **Restock & Daily Usage Planner (`db.js`, `JS/state.js`)**:
  - Track stock on hand, delivery lead time, safety buffer days, and daily usage logs.
  - Computes days until run-out, projected stock with incoming shipments, and suggested reorder quantities.
- **SQLite Persistence (`db.js`)**:
  - Persists state in `shipments.db` (WAL mode) across `shipments`, `nodes`, `tracking_history`, `restock_items`, `usage_logs`, and `app_meta`.

## Prerequisites

- **Node.js `>= 20.0.0`** (uses built-in `node:http`, `node:fs`, `node:path`, and `node:sqlite` — no third-party npm packages required).
  > Note: Make sure your Node.js version supports `node:sqlite` (`DatabaseSync`, available in Node 22.5+ / Node 20+ with flag or newer Node builds).

## Getting Started

1. Open a terminal in the project directory:
   ```bash
   cd ckeckpoint2
   ```
2. Start the server:
   ```bash
   npm start
   ```
   By default, the server listens on `http://localhost:3000` (override with `PORT=<port>`).
3. Open `http://localhost:3000` in your browser.

## Project Structure

```text
ckeckpoint2/
├── CSS/
│   └── style.css             # Custom dark-theme styles and animations
├── JS/
│   ├── config.js             # Network nodes, edges, product catalog, and seed data
│   ├── state.js              # Client/server shared state, simulation step, restock logic
│   ├── telemetry.js          # SSE transport, leader election, and local fallback
│   ├── map.js                # Leaflet OSM map, Topology SVG, and route preview
│   ├── ui.js                 # KPI cards, tables, modals, logs, toasts, and drawer
│   └── main.js               # App boot, form/button bindings, and 3s UI refresh
├── tests/
│   └── telemetry.test.js     # Test suite entry point (npm test)
├── db.js                     # SQLite schema, persistence, and restock calculations
├── index.html                # Dashboard layout and modals
├── package.json              # Scripts and engine metadata
└── server.js                 # HTTP server, static file serving, SSE & REST API
```

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server health, connected SSE client count, and simulation state |
| `GET` | `/api/state` | Full current state snapshot |
| `GET` | `/api/stream` | Server-Sent Events stream (`snapshot` and `tick` events) |
| `POST` | `/api/shipments` | Dispatch a new shipment |
| `POST` | `/api/shipments/:id/status` | Manually update a shipment's status and optional city node |
| `POST` | `/api/shipments/:id/action` | Trigger an action (`ping`, `delay`, `drop_heartbeat`, `missing`, `reroute`, `deliver`) |
| `POST` | `/api/restock` | Add or update a branch/product restock threshold |
| `POST` | `/api/restock/usage` | Log daily usage quantity for a restock item |
| `POST` | `/api/disruption` | Inject a random disruption on an active shipment |
| `POST` | `/api/sim/toggle` | Pause or resume the live telemetry simulation |
| `POST` | `/api/logs/clear` | Clear the telemetry event log |
| `POST` | `/api/reset` | Reset shipments, branch stock, and SQLite DB to baseline |

## Scripts

- `npm start` — Starts `node server.js`
- `npm test` — Runs `node --test tests/telemetry.test.js`
