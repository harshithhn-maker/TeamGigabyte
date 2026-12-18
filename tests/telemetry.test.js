const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { createTelemetryServer } = require('../server.js');
const { initDatabase } = require('../db.js');

function requestJson(baseUrl, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : {}
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: raw ? JSON.parse(raw) : null });
          } catch {
            resolve({ status: res.statusCode, data: raw });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('MAP_CONFIG & PRODUCT_CATALOG cover Karnataka nodes, zoom lock, semantic colors, and 5 categories', () => {
  const { MAP_CONFIG, NETWORK_NODES, STATUS_STYLES, PRODUCT_CATALOG } = globalThis.DM;
  assert.ok(MAP_CONFIG);
  assert.equal(MAP_CONFIG.tileUrl, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  assert.equal(MAP_CONFIG.minZoom, 6);
  assert.equal(MAP_CONFIG.maxBounds.length, 2);
  assert.deepEqual(Object.keys(NETWORK_NODES), ['central', 'mysuru', 'mangaluru', 'hubballi', 'kalaburagi']);
  for (const node of Object.values(NETWORK_NODES)) {
    assert.ok(node.lat >= 11.5 && node.lat <= 18.5);
    assert.ok(node.lng >= 74.0 && node.lng <= 78.6);
  }
  assert.deepEqual(Object.keys(PRODUCT_CATALOG), [
    'Paper & Office Supplies',
    'Electronics',
    'Household Appliances',
    'Furniture',
    'Kitchenware',
    'Clothing'
  ]);
  assert.equal(STATUS_STYLES['In Transit'].hex, '#3b82f6');
  assert.equal(STATUS_STYLES['Delivered'].hex, '#22c55e');
  assert.equal(STATUS_STYLES['Delayed'].hex, '#f59e0b');
  assert.equal(STATUS_STYLES['Missing Anomaly'].hex, '#ef4444');
  assert.equal(STATUS_STYLES['Rerouted'].hex, '#a855f7');
});

test('computeGeoPosition interpolates coordinates and computeHeading returns compass bearing', () => {
  const DM = globalThis.DM;
  const start = DM.computeGeoPosition('central', 'kalaburagi', 0);
  const end = DM.computeGeoPosition('central', 'kalaburagi', 1);
  const mid = DM.computeGeoPosition('central', 'kalaburagi', 0.5);

  assert.equal(start.lat, DM.NETWORK_NODES.central.lat);
  assert.equal(end.lat, DM.NETWORK_NODES.kalaburagi.lat);
  assert.ok(mid.lat > start.lat && mid.lat < end.lat);

  const heading = DM.computeHeading('central', 'hubballi');
  assert.match(heading, /^(N|NE|E|SE|S|SW|W|NW)\s+\d+°$/);

  // Road-curved route waypoints, SVG projection, and splitRouteWaypoints
  const edgePts = DM.getEdgeWaypoints('central', 'hubballi');
  assert.ok(edgePts.length >= 6, 'corridor edge must have curved highway waypoints');
  const altPts = DM.getRouteWaypoints('mangaluru', 'hubballi', ['mangaluru', 'mysuru', 'hubballi']);
  assert.ok(altPts.length >= 12);
  const split = DM.splitRouteWaypoints(altPts, 0.5);
  assert.ok(split.covered.length >= 2 && split.remaining.length >= 2);
  assert.deepEqual(split.covered[split.covered.length - 1], split.remaining[0]);
  const svgPts = DM.projectEdgePointsToSvg('central', 'mysuru');
  assert.equal(svgPts[0][0], DM.NETWORK_NODES.central.x);
  assert.equal(svgPts[svgPts.length - 1][1], DM.NETWORK_NODES.mysuru.y);
  assert.ok(svgPts.length === DM.getEdgeWaypoints('central', 'mysuru').length);
});

test('heartbeat watchdog, drop_heartbeat, stock validation, and delivered lock work properly', () => {
  const { AppState } = globalThis.DM;
  AppState.reset();

  // Over-stock rejection
  assert.throws(
    () =>
      AppState.addShipment({
        origin: 'kalaburagi',
        dest: 'central',
        qty: 2000,
        productType: 'Electronics',
        product: 'Laptops',
        carrier: 'Dunder Fleet Express'
      }),
    /Insufficient stock/
  );

  // Silent GPS drop triggers watchdog after 12s
  const s = AppState.updateStatus('DM-101', 'drop_heartbeat');
  assert.equal(s.silentDrop, true);
  const futureTime = s.lastHeartbeat + globalThis.DM.HEARTBEAT_TIMEOUT_MS + 500;
  const events = AppState.stepSimulation(futureTime);
  assert.equal(s.status, 'Missing Anomaly');
  assert.ok(events.some((e) => e.id === 'DM-101' && e.type === 'missing'));

  // Ping restores signal
  AppState.updateStatus('DM-101', 'ping');
  assert.equal(s.status, 'In Transit');
  assert.equal(s.heartbeatLost, false);

  // Delivered order cannot be updated again
  assert.throws(() => AppState.setManualStatus('DM-106', 'Delayed', 'mysuru'), /Delivered orders cannot be updated again/);
});

test('legacy paper-version SQLite shipments.db is upgraded automatically with zero data loss', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-legacy-'));
  const legacyPath = path.join(tmpDir, 'shipments.db');

  // Create an older paper-only shipments.db schema
  const oldDb = new DatabaseSync(legacyPath);
  oldDb.exec(`
    CREATE TABLE shipments (
      id TEXT PRIMARY KEY,
      cargo TEXT,
      qty INTEGER,
      origin TEXT,
      dest TEXT,
      status TEXT
    );
    INSERT INTO shipments (id, cargo, qty, origin, dest, status)
    VALUES ('DM-900', '500 Reams A4 Standard', 500, 'central', 'mysuru', 'In Transit');
  `);
  oldDb.close();

  // Open with initDatabase() and verify automatic schema upgrade
  const dbLayer = initDatabase(legacyPath, globalThis.DM);
  t.after(() => {
    try { dbLayer.db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  dbLayer.loadIntoAppState(globalThis.DM.AppState);
  const migrated = globalThis.DM.AppState.shipments.find((s) => s.id === 'DM-900');
  assert.ok(migrated);
  assert.equal(migrated.productType, 'Paper & Office Supplies');
  assert.equal(migrated.product, 'A4 Standard Reams');
  assert.equal(migrated.qty, 500);
  assert.ok(migrated.breadcrumbs.length >= 1);

  const restockMatch = globalThis.DM.AppState.restockItems.find(
    (r) => r.branchId === 'mysuru' && r.product === 'A4 Standard Reams'
  );
  assert.ok(restockMatch);
  assert.equal(restockMatch.incomingQty, 500);

  const fkErrors = dbLayer.db.prepare('PRAGMA foreign_key_check').all();
  assert.deepEqual(fkErrors, []);
});

test('CP2-version SQLite schema migrates cleanly to 3NF with zero foreign_key_check errors', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-cp2-'));
  const cp2Path = path.join(tmpDir, 'shipments.db');

  const oldDb = new DatabaseSync(cp2Path);
  oldDb.exec(`
    CREATE TABLE nodes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short TEXT NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      stock INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      role TEXT NOT NULL
    );
    CREATE TABLE shipments (
      id TEXT PRIMARY KEY,
      product_type TEXT,
      product TEXT,
      cargo TEXT,
      qty INTEGER,
      origin TEXT,
      dest TEXT,
      carrier TEXT,
      status TEXT,
      progress REAL,
      eta TEXT,
      expected_delivery TEXT,
      current_city TEXT,
      last_update TEXT,
      lat REAL,
      lng REAL,
      speed_kmh INTEGER,
      heading TEXT,
      silent_drop INTEGER,
      last_heartbeat INTEGER,
      heartbeat_lost INTEGER
    );
    CREATE TABLE restock_items (
      id TEXT PRIMARY KEY,
      branch_id TEXT,
      product_type TEXT,
      product TEXT,
      stock_on_hand INTEGER,
      delivery_days INTEGER,
      safety_days INTEGER,
      avg_daily_usage REAL
    );
    CREATE TABLE usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restock_id TEXT,
      qty_used INTEGER,
      logged_date TEXT,
      logged_at INTEGER
    );
    INSERT INTO nodes VALUES ('central', 'Central Warehouse', 'BLR-WH', 400, 195, 12.9716, 77.5946, 4000, 5000, 'Hub');
    INSERT INTO nodes VALUES ('mysuru', 'Mysuru', 'MYS', 300, 260, 12.2958, 76.6394, 900, 2000, 'Branch');
    INSERT INTO shipments (id, product_type, product, cargo, qty, origin, dest, carrier, status, progress)
    VALUES ('DM-777', 'Electronics', 'Laptops', '40 Laptops', 40, 'central', 'mysuru', 'Dunder Fleet Express', 'In Transit', 0.35);
    INSERT INTO restock_items VALUES ('mysuru::Laptops', 'mysuru', 'Electronics', 'Laptops', 12, 2, 2, 4);
    INSERT INTO usage_logs (restock_id, qty_used, logged_date, logged_at) VALUES ('mysuru::Laptops', 4, '2026-12-17', 1765900000000);
  `);
  oldDb.close();

  const dbLayer = initDatabase(cp2Path, globalThis.DM);
  t.after(() => {
    try { dbLayer.db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  dbLayer.loadIntoAppState(globalThis.DM.AppState);
  const migrated = globalThis.DM.AppState.shipments.find((s) => s.id === 'DM-777');
  assert.ok(migrated);
  assert.equal(migrated.qty, 40);
  assert.ok(Array.isArray(migrated.items) && migrated.items.length === 1);
  assert.ok(globalThis.DM.AppState.usageLogs.some((u) => u.branchId === 'mysuru' && u.qtyUsed === 4));
  const fkErrors = dbLayer.db.prepare('PRAGMA foreign_key_check').all();
  assert.deepEqual(fkErrors, []);
});

test('multi-modal capacity enforcement, corridor pooling, SDG pre-order preview, and carbon override audit', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-3nf-'));
  const dbPath = path.join(tmpDir, 'shipments.db');

  const server = createTelemetryServer({ tickIntervalMs: 5000, dbPath, maxSseClients: 2 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const futureDate = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);

  // 1. Capacity check rejects 250 reams on Light Van (max 200)
  const overCapRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'central',
    dest: 'mysuru',
    qty: 250,
    productType: 'Paper & Office Supplies',
    product: 'A4 Standard Reams',
    modeId: 'van',
    expectedDelivery: futureDate
  });
  assert.equal(overCapRes.status, 400);
  assert.match(overCapRes.data.error, /exceeds .* capacity/i);

  // 2. Dispatch with carbon override logs override_carbon in audit_events
  const overrideRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'central',
    dest: 'hubballi',
    qty: 120,
    productType: 'Paper & Office Supplies',
    product: 'A4 Standard Reams',
    modeId: 'medium_truck',
    expectedDelivery: futureDate,
    sdgOverrideFlag: true
  });
  assert.equal(overrideRes.status, 201);
  const newTripId = overrideRes.data.shipment.id;
  assert.equal(overrideRes.data.shipment.items[0].sdgOverrideFlag, true);
  assert.ok(
    overrideRes.data.snapshot.auditEvents.some(
      (a) => a.eventType === 'override_carbon' && a.shipmentId === newTripId
    )
  );

  // 3. Same-corridor pooling attaches a second order to the trip and increases co2SavedKg
  const beforeCo2 = overrideRes.data.snapshot.co2SavedKg;
  const poolRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newTripId}/pool`, {
    qty: 80,
    productType: 'Electronics',
    product: 'Laptops'
  });
  assert.equal(poolRes.status, 200);
  assert.equal(poolRes.data.shipment.isPooled, true);
  assert.equal(poolRes.data.shipment.qty, 200);
  assert.equal(poolRes.data.shipment.items.length, 2);
  assert.ok(poolRes.data.snapshot.co2SavedKg > beforeCo2);
  assert.ok(
    poolRes.data.snapshot.auditEvents.some(
      (a) => a.eventType === 'pool_join' && a.shipmentId === newTripId
    )
  );

  // 4. Pre-order SDG preview helper detects pool option, carbon alert, and excess buffer risk
  const preview = globalThis.DM.computePreOrderPreview({
    originId: 'central',
    destId: 'hubballi',
    productName: 'A4 Standard Reams',
    qty: 150,
    modeId: 'air',
    inventoryItems: poolRes.data.snapshot.restockItems,
    shipments: poolRes.data.snapshot.shipments
  });
  assert.ok(preview.co2Kg > 0);
  assert.ok(preview.carbonAlert && preview.carbonAlert.penaltyKg > 0);
  assert.ok(preview.bestPool && preview.bestPool.freeReams >= 150);

  // 5. Exact CO2 delta math & real label (no undefined) for 25 reams central -> mysuru via Air Cargo
  const mysuruAirPreview = globalThis.DM.computePreOrderPreview({
    originId: 'central',
    destId: 'mysuru',
    productName: 'A4 Standard Reams',
    qty: 25,
    modeId: 'air',
    inventoryItems: poolRes.data.snapshot.restockItems,
    shipments: poolRes.data.snapshot.shipments
  });
  assert.equal(mysuruAirPreview.distanceKm, 128);
  assert.equal(mysuruAirPreview.co2Kg, 6.4);
  assert.ok(mysuruAirPreview.carbonAlert, 'Air Cargo over 128km must trigger Wait & Save Carbon alert');
  assert.ok(
    mysuruAirPreview.carbonAlert.targetLabel && !String(mysuruAirPreview.carbonAlert.targetLabel).includes('undefined'),
    'carbonAlert.targetLabel must be a real label without undefined'
  );
  assert.equal(
    mysuruAirPreview.carbonAlert.greenerLabel,
    mysuruAirPreview.carbonAlert.targetLabel
  );
  assert.equal(
    mysuruAirPreview.carbonAlert.savedKg,
    Number((mysuruAirPreview.co2Kg - mysuruAirPreview.carbonAlert.altCo2Kg).toFixed(2))
  );
  assert.ok(mysuruAirPreview.carbonAlert.savedKg > 5);
});

test('SQLite SSE server supports shipments, restock usage, delivered lock, and SSE cap', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-srv-'));
  const dbPath = path.join(tmpDir, 'shipments.db');

  const server = createTelemetryServer({ tickIntervalMs: 150, dbPath, maxSseClients: 2 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. State endpoint includes restockItems
  const stateRes = await requestJson(baseUrl, 'GET', '/api/state');
  assert.equal(stateRes.status, 200);
  assert.ok(Array.isArray(stateRes.data.shipments));
  assert.ok(Array.isArray(stateRes.data.restockItems));
  assert.ok(stateRes.data.restockItems.length >= 4);

  // 2. Reject past expectedDelivery date
  const pastRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'central',
    dest: 'kalaburagi',
    qty: 10,
    productType: 'Electronics',
    product: 'Smartphones',
    expectedDelivery: '2020-01-01'
  });
  assert.equal(pastRes.status, 400);

  // 3. Dispatch a valid shipment
  const futureDate = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
  const dispatchRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'central',
    dest: 'kalaburagi',
    qty: 30,
    productType: 'Electronics',
    product: 'Smartphones',
    carrier: 'Dunder Fleet Express',
    expectedDelivery: futureDate
  });
  assert.equal(dispatchRes.status, 201);
  const newId = dispatchRes.data.shipment.id;

  // 4. Update status to Out for Delivery at Hubballi
  const statusRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newId}/status`, {
    status: 'Out for Delivery',
    cityId: 'hubballi'
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.data.shipment.status, 'Out for Delivery');
  assert.equal(statusRes.data.shipment.currentCity, 'Hubballi');

  // 5. Restock upsert + usage logging calculates avgDailyUsage & recommendation
  const restockSave = await requestJson(baseUrl, 'POST', '/api/restock', {
    branchId: 'kalaburagi',
    productType: 'Electronics',
    product: 'Smartphones',
    stockOnHand: 20,
    deliveryDays: 2,
    safetyDays: 2
  });
  assert.equal(restockSave.status, 200);

  const badUsageRes = await requestJson(baseUrl, 'POST', '/api/restock/usage', {
    restockId: 'kalaburagi::Smartphones',
    qtyUsed: -5
  });
  assert.equal(badUsageRes.status, 400);

  const usageRes = await requestJson(baseUrl, 'POST', '/api/restock/usage', {
    restockId: 'kalaburagi::Smartphones',
    qtyUsed: 15
  });
  assert.equal(usageRes.status, 200);
  const trackedItem = usageRes.data.snapshot.restockItems.find(
    (r) => r.id === 'kalaburagi::Smartphones'
  );
  assert.equal(trackedItem.stockOnHand, 20);
  assert.equal(trackedItem.avgDailyUsage, 15);
  assert.equal(trackedItem.incomingQty, 30);
  assert.match(trackedItem.recommendation, /Speed up incoming shipment/);

  // 6. Deliver shipment and verify Delivered lock prevents further updates
  const deliverRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newId}/action`, {
    action: 'deliver'
  });
  assert.equal(deliverRes.status, 200);
  assert.equal(deliverRes.data.shipment.status, 'Delivered');

  const lockedRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newId}/status`, {
    status: 'Delayed',
    cityId: 'kalaburagi'
  });
  assert.equal(lockedRes.status, 400);
  assert.match(lockedRes.data.error, /Delivered orders cannot be updated again/);

  // 7. Verify SSE stream, background simulation ticks (applySimulationEventsTx), and maxSseClients cap
  const streams = [];
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => {
      const req = http.get(`${baseUrl}/api/stream`, (res) => {
        streams.push({ req, res });
        res.once('data', () => resolve());
      });
      req.on('error', () => {});
    });
  }
  await new Promise((r) => setTimeout(r, 220));
  const healthRes = await requestJson(baseUrl, 'GET', '/api/health');
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.data.clients <= 2);
  streams.forEach(({ req }) => req.destroy());
});

test('computeSdgBreakdown reconciles SDG 9, SDG 12, and SDG 13 totals with itemized rows', () => {
  const DM = globalThis.DM;
  const snap = DM.AppState.reset();
  const b1 = DM.computeSdgBreakdown(snap);

  assert.equal(
    b1.sdg9.scorePct,
    Math.round((b1.sdg9.fulfilledDemand / b1.sdg9.totalDemand) * 100)
  );
  assert.ok(b1.sdg9.penaltyItems.length >= 2);

  assert.equal(b1.sdg12.baselineReams + b1.sdg12.deliveredSum - b1.sdg12.overstockPenalties, b1.sdg12.total);
  const sum12Rows = b1.sdg12.rows.reduce((sum, r) => sum + r.delta, 0);
  assert.equal(sum12Rows, b1.sdg12.total);

  const sum13Saved = Number(b1.sdg13.rows.reduce((sum, r) => sum + r.savedKg, 0).toFixed(2));
  assert.equal(sum13Saved, b1.sdg13.totalKg);
  assert.equal(Number((b1.sdg13.totalBaselineKg - b1.sdg13.totalActualKg).toFixed(2)), b1.sdg13.totalKg);

  // When all penalties are resolved, SDG 9 reports 100% and empty penaltyItems
  DM.AppState.shipments.forEach((s) => {
    if (s.status === 'Delayed' || s.status === 'Missing Anomaly') s.status = 'In Transit';
    s.expectedDelivery = '2099-01-01';
  });
  const bClean = DM.computeSdgBreakdown(DM.AppState);
  assert.equal(bClean.sdg9.scorePct, 100);
  assert.equal(bClean.sdg9.penaltyItems.length, 0);
});

test('CP3 Supplier Scorecard tracks reliability tiers, upgrades pre-CP3 DBs, and syncs live mutations', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-cp3-'));
  const dbPath = path.join(tmpDir, 'shipments.db');

  const server = createTelemetryServer({ tickIntervalMs: 5000, dbPath, maxSseClients: 2 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Seed state differentiates active-only vs delayed vs missing-anomaly carriers (never 100/100 for 0% completed)
  const supRes = await requestJson(baseUrl, 'GET', '/api/suppliers');
  assert.equal(supRes.status, 200);
  assert.ok(Array.isArray(supRes.data.suppliers) && supRes.data.suppliers.length >= 4);
  const malnad = supRes.data.suppliers.find((s) => s.name === 'Malnad Freight Co.');
  const deccan = supRes.data.suppliers.find((s) => s.name === 'Deccan Paper Haulers');
  const dunder = supRes.data.suppliers.find((s) => s.name === 'Dunder Fleet Express');
  const kaveri = supRes.data.suppliers.find((s) => s.name === 'Kaveri Logistics');
  assert.equal(dunder.onTimeRatePct, null);
  assert.equal(kaveri.onTimeRatePct, null);
  assert.ok(dunder.reliabilityScore < 85 && dunder.trustTier === 'Watchlist');
  assert.ok(kaveri.reliabilityScore < 85 && kaveri.trustTier === 'Watchlist');
  assert.equal(deccan.onTimeRatePct, 0);
  assert.equal(deccan.avgDelayHrs, 0.75);
  assert.equal(deccan.trustTier, 'Critical Risk');
  assert.equal(malnad.onTimeRatePct, 50);
  assert.equal(malnad.avgDelayHrs, 1);
  assert.equal(malnad.trustTier, 'Critical Risk');
  assert.ok(supRes.data.backupRecommendation);
  assert.notEqual(supRes.data.backupRecommendation.recommendedBackup.trustTier, 'Critical Risk');

  // 2. Rerouting and Delivering DM-103 restores Malnad Freight Co. to Trusted (100% 2/2)
  const rerouteRes = await requestJson(baseUrl, 'POST', '/api/shipments/DM-103/action', { action: 'reroute' });
  assert.equal(rerouteRes.status, 200);
  const deliverRes = await requestJson(baseUrl, 'POST', '/api/shipments/DM-103/action', { action: 'deliver' });
  assert.equal(deliverRes.status, 200);
  const malnadAfter = deliverRes.data.snapshot.suppliers.find((s) => s.name === 'Malnad Freight Co.');
  assert.equal(malnadAfter.deliveredOnTime, 2);
  assert.equal(malnadAfter.onTimeRatePct, 100);
  assert.equal(malnadAfter.reliabilityScore, 100);
  assert.equal(malnadAfter.trustTier, 'Trusted');

  // 3. Marking Dunder Fleet Express DM-101 as Missing Anomaly drops Dunder to Critical Risk and recommends Malnad (real history)
  const missRes = await requestJson(baseUrl, 'POST', '/api/shipments/DM-101/action', { action: 'missing' });
  assert.equal(missRes.status, 200);
  const dunderAfterMiss = missRes.data.snapshot.suppliers.find((s) => s.name === 'Dunder Fleet Express');
  assert.equal(dunderAfterMiss.missingAnomalyCount, 1);
  assert.equal(dunderAfterMiss.avgDelayHrs, 2);
  assert.equal(dunderAfterMiss.trustTier, 'Critical Risk');
  const supAfterMiss = await requestJson(baseUrl, 'GET', '/api/suppliers');
  assert.equal(supAfterMiss.data.backupRecommendation.recommendedBackup.name, 'Malnad Freight Co.');
});

test('CP4 policies, NETWORK_EDGES shortest-path optimizer, surplus auto-rebalance, cooldowns, and /memo agent', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-cp4-'));
  const dbPath = path.join(tmpDir, 'shipments.db');

  const server = createTelemetryServer({ tickIntervalMs: 5000, dbPath, maxSseClients: 2 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Single Source of Truth: getActionNeededRestockItems matches snapshot.inventoryAlerts
  const stRes = await requestJson(baseUrl, 'GET', '/api/state');
  assert.equal(stRes.status, 200);
  assert.equal(stRes.data.policies.autoSimulateUsage, false);
  const actionCount = globalThis.DM.getActionNeededRestockItems(stRes.data.restockItems).length;
  assert.equal(actionCount, stRes.data.inventoryAlerts.length);

  // 2. NETWORK_EDGES optimizer picks an alternate path around Missing Anomaly corridor (mangaluru -> hubballi)
  const routePlan = globalThis.DM.optimizeRoute('mangaluru', 'hubballi', 300, stRes.data, stRes.data.policies, {
    modeId: 'medium_truck'
  });
  assert.ok(routePlan);
  assert.ok(Array.isArray(routePlan.path) && routePlan.path.length >= 2);
  // Because mangaluru <-> hubballi carries DM-103 (Missing Anomaly, 4.5x), optimizer prefers multi-hop bypass via mysuru
  assert.ok(routePlan.path.length > 2);

  // 3. Apply Route persists alternatePath & deltaCo2Kg atomically
  const applyRes = await requestJson(baseUrl, 'POST', '/api/shipments/DM-103/apply-route', {});
  assert.equal(applyRes.status, 200);
  assert.equal(applyRes.data.shipment.status, 'Rerouted');
  assert.ok(Array.isArray(applyRes.data.shipment.alternatePath) && applyRes.data.shipment.alternatePath.length > 2);

  // 4. Policy update & Surplus-Safe Auto-Rebalance
  const polRes = await requestJson(baseUrl, 'POST', '/api/policies', {
    priority: 'speed',
    maxBudgetPerTransfer: 25000,
    carbonCapKg: 200
  });
  assert.equal(polRes.status, 200);
  assert.equal(polRes.data.policies.priority, 'speed');

  const topAlert = polRes.data.snapshot.inventoryAlerts[0];
  if (topAlert && topAlert.rebalancePlan) {
    assert.ok(topAlert.rebalancePlan.surplusReams >= topAlert.qtyRecommended);
    const rebRes = await requestJson(baseUrl, 'POST', '/api/warehouse/rebalance', {
      alertKey: topAlert.alertKey
    });
    assert.equal(rebRes.status, 201);
    assert.equal(rebRes.data.shipment.origin, topAlert.rebalancePlan.originId);
    assert.equal(rebRes.data.shipment.dest, topAlert.branchId);
  }

  // 5. /memo guardrail rejects empty, short, gibberish, and irrelevant memos without mutating state or audit_events
  const beforeStateRes = await requestJson(baseUrl, 'GET', '/api/state');
  const beforeShipCount = beforeStateRes.data.shipments.length;
  const beforeAuditCount = (beforeStateRes.data.auditEvents || []).length;
  const beforePriority = beforeStateRes.data.policies.priority;

  for (const badMemo of ['', 'hi', 'asdfghjkl', 'tell me a joke about cats', 'how much does a pizza cost']) {
    const badRes = await requestJson(baseUrl, 'POST', '/memo', { memo: badMemo });
    assert.equal(badRes.status, 200);
    assert.equal(badRes.data.status, 'ignored');
    assert.equal(badRes.data.provider, 'Ignored');
    assert.equal(
      badRes.data.reason,
      'Not an actionable supply chain memo. Try mentioning a shipment (DM-101), branch (Mysuru), supplier, or restock/reroute instruction.'
    );
  }
  const afterIgnoredState = await requestJson(baseUrl, 'GET', '/api/state');
  assert.equal(afterIgnoredState.data.shipments.length, beforeShipCount);
  assert.equal((afterIgnoredState.data.auditEvents || []).length, beforeAuditCount);
  assert.equal(afterIgnoredState.data.policies.priority, beforePriority);

  // 5b. /memo endpoint returns structured JSON decision card with provider badge on valid memo
  const memoRes = await requestJson(baseUrl, 'POST', '/memo', {
    memo: 'Expedite DM-102 around delayed corridor and prioritize cost'
  });
  assert.equal(memoRes.status, 200);
  assert.equal(memoRes.data.status, 'executed');
  assert.equal(memoRes.data.provider, 'Fallback (Rule-based)');
  assert.ok(typeof memoRes.data.thought === 'string' && memoRes.data.thought.length > 5);
  assert.ok(typeof memoRes.data.action_taken === 'string' && memoRes.data.action_taken.length > 5);
  assert.ok(Array.isArray(memoRes.data.affected_branches));
  assert.ok(memoRes.data.sdg_delta && typeof memoRes.data.sdg_delta === 'object');
  assert.ok(memoRes.data.meta && typeof memoRes.data.meta.latencyMs === 'number');
  assert.ok(typeof memoRes.data.meta.matchedRule === 'string' && memoRes.data.meta.matchedRule.length > 0);
  assert.ok(memoRes.data.meta.sdgComparison && memoRes.data.meta.sdgComparison.before && memoRes.data.meta.sdgComparison.after);
  assert.equal(typeof memoRes.data.meta.sdgComparison.before.sdg12, 'number');
  assert.equal(typeof memoRes.data.meta.sdgComparison.before.sdg13, 'number');
  assert.ok(memoRes.data.snapshot.lastMemoDecision);

  const memoRouteRes = await requestJson(baseUrl, 'POST', '/memo', {
    memo: 'Reroute DM-103 avoiding Hubballi delay'
  });
  assert.equal(memoRouteRes.status, 200);
  assert.equal(memoRouteRes.data.status, 'executed');
  assert.equal(memoRouteRes.data.meta.matchedRule, 'shipment_route_optimize (DM-103)');
  assert.equal(typeof memoRouteRes.data.meta.sdgComparison.after.sdg13, 'number');

  // 5c. Policy memo followed by manual /api/policies override clears stale policy decision & stamps unique toast ID
  const memoCarbonRes = await requestJson(baseUrl, 'POST', '/memo', {
    memo: 'Switch policy priority to carbon'
  });
  assert.equal(memoCarbonRes.status, 200);
  assert.equal(memoCarbonRes.data.meta.matchedRule, 'policy_priority_carbon');
  assert.ok(memoCarbonRes.data.toast && memoCarbonRes.data.toast.id);
  const manualCostRes = await requestJson(baseUrl, 'POST', '/api/policies', { priority: 'cost' });
  assert.equal(manualCostRes.status, 200);
  assert.equal(manualCostRes.data.policies.priority, 'cost');
  assert.equal(manualCostRes.data.snapshot.lastMemoDecision, null);
  assert.ok(manualCostRes.data.toast && manualCostRes.data.toast.id);
  assert.notEqual(manualCostRes.data.toast.id, memoCarbonRes.data.toast.id);

  // 6. Alert deduplication cooldown fires once then suppresses repeats inside alertCooldownMs
  const dbLayer = initDatabase(path.join(tmpDir, 'cooldown.db'), globalThis.DM);
  const localState = globalThis.DM.AppState.reset();
  dbLayer.loadIntoAppState(localState);
  const firstFire = dbLayer.evaluateInventoryAlertsTx(localState, 1000000);
  const secondFire = dbLayer.evaluateInventoryAlertsTx(localState, 1005000);
  assert.ok(firstFire.length > 0);
  assert.equal(secondFire.length, 0);
  dbLayer.db.close();
});
