const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createTelemetryServer } = require('../server.js');

function requestJson(baseUrl, method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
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

test('MAP_CONFIG provides keyless OpenStreetMap tile template, Karnataka nodes, and strict semantic colors', () => {
  const { MAP_CONFIG, NETWORK_NODES, STATUS_STYLES } = globalThis.DM;
  assert.ok(MAP_CONFIG);
  assert.equal(MAP_CONFIG.tileUrl, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  assert.equal(MAP_CONFIG.initialCenter.length, 2);
  assert.deepEqual(Object.keys(NETWORK_NODES), ['central', 'mysuru', 'mangaluru', 'hubballi', 'kalaburagi']);
  for (const node of Object.values(NETWORK_NODES)) {
    assert.ok(node.lat >= 11.5 && node.lat <= 18.5, `Expected Karnataka latitude for ${node.name}`);
    assert.ok(node.lng >= 74.0 && node.lng <= 78.6, `Expected Karnataka longitude for ${node.name}`);
  }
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
});

test('heartbeat watchdog automatically flags Missing Anomaly and ping recovers it', () => {
  const { AppState } = globalThis.DM;
  const target = AppState.shipments.find((s) => s.id === 'DM-101');
  assert.ok(target);

  // Simulate silent GPS drop older than 12s
  target.lastHeartbeat = Date.now() - (globalThis.DM.HEARTBEAT_TIMEOUT_MS + 3000);
  const events = AppState.stepSimulation(Date.now());

  assert.equal(target.status, 'Missing Anomaly');
  assert.equal(target.heartbeatLost, true);
  assert.equal(target.speedKmh, 0);
  assert.ok(events.some((ev) => ev.id === 'DM-101' && ev.type === 'missing'));

  // Operator pings GPS to restore signal
  AppState.updateStatus('DM-101', 'ping');
  assert.equal(target.status, 'In Transit');
  assert.equal(target.heartbeatLost, false);
  assert.ok(target.speedKmh > 0);
});

test('drop_heartbeat lets watchdog expire naturally and addShipment rejects insufficient stock', () => {
  const { AppState } = globalThis.DM;
  AppState.reset();

  // Stock validation
  assert.throws(
    () =>
      AppState.addShipment({
        origin: 'kalaburagi',
        dest: 'central',
        qty: 2000,
        paperType: 'A4 Standard',
        carrier: 'Dunder Fleet Express'
      }),
    /Insufficient stock/
  );

  // Silent GPS drop prevents heartbeat refresh during stepSimulation
  const s = AppState.updateStatus('DM-101', 'drop_heartbeat');
  assert.equal(s.silentDrop, true);
  const futureTime = s.lastHeartbeat + globalThis.DM.HEARTBEAT_TIMEOUT_MS + 500;
  const events = AppState.stepSimulation(futureTime);
  assert.equal(s.status, 'Missing Anomaly');
  assert.ok(events.some((e) => e.id === 'DM-101' && e.type === 'missing'));
});

test('SSE telemetry server streams snapshots and handles shipment dispatch/actions', async (t) => {
  const server = createTelemetryServer({ tickIntervalMs: 150 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Verify initial state endpoint
  const stateRes = await requestJson(baseUrl, 'GET', '/api/state');
  assert.equal(stateRes.status, 200);
  assert.ok(Array.isArray(stateRes.data.shipments));
  assert.ok(stateRes.data.shipments.length >= 6);

  // 2. Verify SSE stream emits snapshot and tick events
  await new Promise((resolve, reject) => {
    const req = http.get(`${baseUrl}/api/stream`, (res) => {
      assert.equal(res.statusCode, 200);
      assert.match(res.headers['content-type'], /text\/event-stream/);
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk.toString();
        if (buffer.includes('event: snapshot') && buffer.includes('event: tick')) {
          req.destroy();
          resolve();
        }
      });
    });
    req.on('error', (err) => {
      if (err.code !== 'ECONNRESET') reject(err);
    });
    setTimeout(() => reject(new Error('Timed out waiting for SSE events')), 3000);
  });

  // 3. Dispatch a new shipment via POST /api/shipments (and reject over-stock)
  const overStockRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'kalaburagi',
    dest: 'central',
    qty: 2000,
    paperType: 'A4 Standard',
    carrier: 'Dunder Fleet Express'
  });
  assert.equal(overStockRes.status, 400);

  const dispatchRes = await requestJson(baseUrl, 'POST', '/api/shipments', {
    origin: 'central',
    dest: 'kalaburagi',
    qty: 250,
    paperType: 'Recycled Eco',
    carrier: 'Dunder Fleet Express',
    expectedDelivery: '2026-12-24'
  });
  assert.equal(dispatchRes.status, 201);
  const newId = dispatchRes.data.shipment.id;
  assert.ok(newId.startsWith('DM-'));
  assert.equal(dispatchRes.data.shipment.expectedDelivery, '2026-12-24');

  // 4. Update status + current city via POST /api/shipments/:id/status
  const statusRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newId}/status`, {
    status: 'In Transit',
    cityId: 'hubballi'
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.data.shipment.currentCity, 'Hubballi');

  // 5. Mark delivered via POST /api/shipments/:id/action
  const deliverRes = await requestJson(baseUrl, 'POST', `/api/shipments/${newId}/action`, {
    action: 'deliver'
  });
  assert.equal(deliverRes.status, 200);
  assert.equal(deliverRes.data.shipment.status, 'Delivered');
  assert.equal(deliverRes.data.shipment.progress, 1);

  // 6. Verify reset endpoint restores baseline
  const resetRes = await requestJson(baseUrl, 'POST', '/api/reset');
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.snapshot.shipments.length, 6);

  // 7. Verify static serving and protected asset boundaries
  const htmlRes = await requestJson(baseUrl, 'GET', '/index.html');
  assert.equal(htmlRes.status, 200);
  const pkgRes = await requestJson(baseUrl, 'GET', '/package.json');
  assert.equal(pkgRes.status, 404);
  const serverRes = await requestJson(baseUrl, 'GET', '/server.js');
  assert.equal(serverRes.status, 404);

  // 8. Verify maxSseClients cap evicts stale SSE sockets so HTTP/1.1 never starves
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
  await new Promise((r) => setTimeout(r, 40));
  const healthRes = await requestJson(baseUrl, 'GET', '/api/health');
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.data.clients <= 2, `Expected at most 2 SSE clients, got ${healthRes.data.clients}`);
  streams.forEach(({ req }) => req.destroy());
});
