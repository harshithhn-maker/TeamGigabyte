const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

require('./js/config.js');
require('./js/state.js');

const ROOT_DIR = __dirname;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function createTelemetryServer(options = {}) {
  const tickIntervalMs = options.tickIntervalMs || 1000;
  const DM = globalThis.DM;
  const AppState = DM.AppState;

  // Reset initial boot logs once if empty
  function seedBootLogs() {
    if (AppState.logs.length === 0) {
      AppState.addLog('Command Center initialized (Real-Time SSE Telemetry Engine).', 'info');
      AppState.addLog('ALERT: <strong>DM-103</strong> missing telemetry detected between Mangaluru & Hubballi.', 'missing');
      AppState.addLog('<strong>DM-102</strong> delayed en route to Kalaburagi (+45m supplier lag).', 'delay');
    }
  }
  seedBootLogs();

  const sseClients = new Set();

  function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  }

  function broadcastSse(eventName, payload) {
    const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(data);
      } else {
        sseClients.delete(client);
      }
    }
  }

  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 1024 * 64) {
          reject(new Error('Payload too large'));
          req.destroy();
        }
      });
      req.on('end', () => {
        if (!raw.trim()) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new Error('Invalid JSON payload'));
        }
      });
      req.on('error', reject);
    });
  }

  function applyActionAndBroadcast(id, action) {
    const s = AppState.updateStatus(id, action);
    if (!s) return null;

    const { nodes } = AppState;
    let toast = null;

    if (action === 'delay') {
      AppState.addLog(
        `<strong>${s.id}</strong> marked <b>Delayed</b> on ${nodes[s.origin].short} → ${nodes[s.dest].short}.`,
        'delay'
      );
      toast = { title: 'Shipment Delayed', message: `${s.id} encountered transit/supplier delay.`, type: 'delay' };
    } else if (action === 'missing') {
      AppState.addLog(
        `ALERT: <strong>${s.id}</strong> flagged as <b>Missing Anomaly</b>! Telemetry signal lost.`,
        'missing'
      );
      toast = { title: 'Missing Paper Anomaly!', message: `${s.id} stopped reporting telemetry.`, type: 'missing' };
    } else if (action === 'drop_heartbeat') {
      AppState.addLog(
        `WARN: <strong>${s.id}</strong> entered GPS dead-zone (12s watchdog countdown started).`,
        'delay'
      );
      toast = { title: 'GPS Dead-Zone', message: `${s.id} stopped sending heartbeats.`, type: 'delay' };
    } else if (action === 'reroute') {
      AppState.addLog(
        `<strong>${s.id}</strong> <b>Rerouted</b> via optimized backup corridor (+18kg CO₂ saved).`,
        'reroute'
      );
      toast = { title: 'Shipment Rerouted', message: `${s.id} assigned to optimal alternate path.`, type: 'reroute' };
    } else if (action === 'ping') {
      AppState.addLog(
        `<strong>${s.id}</strong> GPS heartbeat verified (${s.lat}, ${s.lng}) — signal healthy.`,
        'transit'
      );
      toast = { title: 'GPS Heartbeat Restored', message: `${s.id} telemetry ping succeeded.`, type: 'info' };
    } else if (action === 'deliver') {
      AppState.addLog(
        `<strong>${s.id}</strong> <b>Delivered</b> to ${nodes[s.dest].name} (+${s.qty} reams).`,
        'delivered'
      );
      toast = { title: 'Delivery Confirmed', message: `${s.id} arrived at ${nodes[s.dest].name}.`, type: 'delivered' };
    }

    const snapshot = AppState.getSnapshot();
    broadcastSse('snapshot', { snapshot, toast });
    return { shipment: s, snapshot, toast };
  }

  function serveStatic(reqPath, res) {
    const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
    if (cleanPath.includes('..')) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    const isAllowedAsset =
      cleanPath === '/index.html' ||
      cleanPath.startsWith('/css/') ||
      cleanPath.startsWith('/js/');
    if (!isAllowedAsset) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const resolved = path.resolve(ROOT_DIR, '.' + cleanPath);
    if (!resolved.startsWith(ROOT_DIR + path.sep)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    fs.readFile(resolved, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/api/health') {
      return sendJson(res, 200, { ok: true, clients: sseClients.size, isSimRunning: AppState.isSimRunning });
    }

    if (req.method === 'GET' && urlPath === '/api/state') {
      return sendJson(res, 200, AppState.getSnapshot());
    }

    if (req.method === 'GET' && urlPath === '/api/stream') {
      const maxSseClients = options.maxSseClients || 2;
      while (sseClients.size >= maxSseClients) {
        const oldest = sseClients.values().next().value;
        sseClients.delete(oldest);
        if (oldest && !oldest.writableEnded) {
          oldest.end();
        }
      }
      if (req.socket && typeof req.socket.setNoDelay === 'function') {
        req.socket.setNoDelay(true);
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }
      res.write(`event: snapshot\ndata: ${JSON.stringify({ snapshot: AppState.getSnapshot() })}\n\n`);
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && urlPath === '/api/shipments') {
      try {
        const body = await readJsonBody(req);
        const { origin, dest, qty, paperType, carrier, expectedDelivery } = body;
        if (!origin || !dest || origin === dest || !AppState.nodes[origin] || !AppState.nodes[dest]) {
          return sendJson(res, 400, { error: 'Origin and destination branches must be valid and distinct.' });
        }
        const parsedQty = Math.max(50, Math.min(5000, parseInt(qty, 10) || 400));
        if (parsedQty > AppState.nodes[origin].stock) {
          return sendJson(res, 400, {
            error: `Insufficient stock at ${AppState.nodes[origin].name}: requested ${parsedQty} reams, available ${AppState.nodes[origin].stock} reams.`
          });
        }
        const created = AppState.addShipment({
          origin,
          dest,
          qty: parsedQty,
          paperType: paperType || 'A4 Standard',
          carrier: carrier || 'Dunder Fleet Express',
          expectedDelivery
        });
        AppState.addLog(
          `Dispatched <strong>${created.id}</strong> (${parsedQty} reams ${paperType || 'A4 Standard'}) from ${AppState.nodes[origin].name} to ${AppState.nodes[dest].name}.`,
          'info'
        );
        const toast = {
          title: 'Shipment Dispatched',
          message: `${created.id} scheduled via ${created.carrier}.`,
          type: 'info'
        };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 201, { shipment: created, snapshot });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    const statusMatch = urlPath.match(/^\/api\/shipments\/([^/]+)\/status$/);
    if (req.method === 'POST' && statusMatch) {
      try {
        const shipmentId = decodeURIComponent(statusMatch[1]);
        const body = await readJsonBody(req);
        const allowedStatuses = new Set(DM.STATUS_LIST.filter((s) => s !== 'All'));
        if (!allowedStatuses.has(body.status)) {
          return sendJson(res, 400, { error: 'Invalid status value.' });
        }
        if (body.cityId && !AppState.nodes[body.cityId]) {
          return sendJson(res, 400, { error: 'Invalid current city node.' });
        }
        const updated = AppState.setManualStatus(shipmentId, body.status, body.cityId || null);
        if (!updated) {
          return sendJson(res, 404, { error: `Shipment ${shipmentId} not found.` });
        }
        const cityLabel = body.cityId ? ` at ${AppState.nodes[body.cityId].name}` : '';
        AppState.addLog(`<strong>${updated.id}</strong> updated to <b>${updated.status}</b>${cityLabel}.`, 'info');
        const toast = { title: 'Status Updated', message: `${updated.id} → ${updated.status}${cityLabel}.`, type: 'info' };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { shipment: updated, snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    const actionMatch = urlPath.match(/^\/api\/shipments\/([^/]+)\/action$/);
    if (req.method === 'POST' && actionMatch) {
      try {
        const shipmentId = decodeURIComponent(actionMatch[1]);
        const body = await readJsonBody(req);
        const allowed = new Set(['delay', 'missing', 'drop_heartbeat', 'reroute', 'deliver', 'ping']);
        if (!allowed.has(body.action)) {
          return sendJson(res, 400, { error: 'Unsupported shipment action.' });
        }
        const result = applyActionAndBroadcast(shipmentId, body.action);
        if (!result) {
          return sendJson(res, 404, { error: `Shipment ${shipmentId} not found.` });
        }
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && urlPath === '/api/disruption') {
      const candidates = AppState.shipments.filter(
        (s) => s.status === 'In Transit' || s.status === 'Scheduled'
      );
      if (candidates.length === 0) {
        return sendJson(res, 200, {
          snapshot: AppState.getSnapshot(),
          toast: {
            title: 'No Eligible Shipments',
            message: 'Dispatch a new shipment to inject a disruption.',
            type: 'info'
          }
        });
      }
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const roll = Math.random();
      const action = roll > 0.65 ? 'missing' : roll > 0.35 ? 'drop_heartbeat' : 'delay';
      const result = applyActionAndBroadcast(target.id, action);
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && urlPath === '/api/sim/toggle') {
      AppState.isSimRunning = !AppState.isSimRunning;
      AppState.addLog(
        AppState.isSimRunning
          ? 'Live telemetry stream resumed.'
          : 'Live telemetry stream paused by operator.',
        'info'
      );
      const snapshot = AppState.getSnapshot();
      broadcastSse('snapshot', { snapshot });
      return sendJson(res, 200, { isSimRunning: AppState.isSimRunning, snapshot });
    }

    if (req.method === 'POST' && urlPath === '/api/logs/clear') {
      AppState.clearLogs();
      AppState.addLog('Telemetry log cleared.', 'info');
      const snapshot = AppState.getSnapshot();
      broadcastSse('snapshot', { snapshot });
      return sendJson(res, 200, { snapshot });
    }

    if (req.method === 'POST' && urlPath === '/api/reset') {
      AppState.reset();
      seedBootLogs();
      const snapshot = AppState.getSnapshot();
      const toast = { title: 'Demo Reset', message: 'Restored initial shipments and stock levels.', type: 'info' };
      broadcastSse('snapshot', { snapshot, toast });
      return sendJson(res, 200, { snapshot, toast });
    }

    if (req.method === 'GET') {
      return serveStatic(urlPath, res);
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  const tickHandle = setInterval(() => {
    if (!AppState.isSimRunning) return;
    const events = AppState.stepSimulation(Date.now());
    events.forEach((ev) => AppState.addLog(ev.message, ev.type));
    const alertEvent = events.find((e) => e.type === 'missing');
    const toast = alertEvent
      ? { title: 'Watchdog Alert!', message: `${alertEvent.id} missed GPS heartbeat.`, type: 'missing' }
      : null;
    broadcastSse('tick', { snapshot: AppState.getSnapshot(), toast });
  }, tickIntervalMs);

  const keepAliveHandle = setInterval(() => {
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(': keepalive\n\n');
      }
    }
  }, 15000);

  server.on('close', () => {
    clearInterval(tickHandle);
    clearInterval(keepAliveHandle);
    for (const client of sseClients) {
      if (!client.writableEnded) client.end();
    }
    sseClients.clear();
  });

  server.keepAliveTimeout = 2000;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createTelemetryServer();
  server.listen(port, () => {
    console.log(`Dunder Mifflin Command Center listening at http://localhost:${port}`);
  });
}

module.exports = { createTelemetryServer };
