const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

require('./js/config.js');
require('./js/state.js');
const { initDatabase } = require('./db.js');

const ROOT_DIR = __dirname;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function resolveDatabasePath(customPath) {
  if (customPath) return customPath;
  if (process.env.VERCEL) {
    const tmpDbPath = path.join('/tmp', 'shipments.db');
    const bundledDbPath = path.join(ROOT_DIR, 'shipments.db');
    if (!fs.existsSync(tmpDbPath) && fs.existsSync(bundledDbPath)) {
      try {
        fs.copyFileSync(bundledDbPath, tmpDbPath);
      } catch {
        // Ignore copy failure; initDatabase creates a fresh DB in /tmp
      }
    }
    return tmpDbPath;
  }
  return path.join(ROOT_DIR, 'shipments.db');
}

function createTelemetryServer(options = {}) {
  const tickIntervalMs = options.tickIntervalMs || 3000;
  const dbPath = resolveDatabasePath(options.dbPath);
  const DM = globalThis.DM;
  const AppState = DM.AppState;

  const dbLayer = initDatabase(dbPath, DM);
  dbLayer.loadIntoAppState(AppState);

  function seedBootLogs() {
    if (AppState.logs.length === 0) {
      AppState.addLog('Command Center ready (3s live telemetry).', 'info');
      AppState.addLog('ALERT: <strong>DM-103</strong> missing telemetry detected between Mangaluru & Hubballi.', 'missing');
      AppState.addLog('<strong>DM-102</strong> delayed en route to Kalaburagi (+45m supplier lag).', 'delay');
    }
  }
  seedBootLogs();

  const sseClients = new Set();
  let toastSeq = 0;

  function stampToast(toast) {
    if (!toast) return null;
    if (toast.id) return toast;
    return { id: `t-${Date.now()}-${++toastSeq}`, ...toast };
  }

  function sendJson(res, statusCode, payload) {
    const stamped = payload && payload.toast ? { ...payload, toast: stampToast(payload.toast) } : payload;
    const body = JSON.stringify(stamped);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  }

  function broadcastSse(eventName, payload) {
    const stamped = payload && payload.toast ? { ...payload, toast: stampToast(payload.toast) } : payload;
    const data = `event: ${eventName}\ndata: ${JSON.stringify(stamped)}\n\n`;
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
    const s = dbLayer.applyActionTx(AppState, id, action);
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
      toast = { title: 'Missing Anomaly!', message: `${s.id} stopped reporting telemetry.`, type: 'missing' };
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
        `<strong>${s.id}</strong> <b>Delivered</b> to ${nodes[s.dest].name} (+${s.qty} ${s.product}).`,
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

    if (req.method === 'GET' && urlPath === '/api/suppliers') {
      const suppliers = Array.isArray(AppState.suppliers) ? AppState.suppliers : [];
      const critical = suppliers.filter((s) => s.trustTier === 'Critical Risk');
      const bestAlt = DM.pickRecommendedBackupVendor(suppliers);
      return sendJson(res, 200, {
        suppliers,
        criticalCount: critical.length,
        backupRecommendation: critical.length && bestAlt ? { flagged: critical, recommendedBackup: bestAlt } : null
      });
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
        const {
          origin,
          dest,
          qty,
          productType,
          product,
          paperType,
          skuId,
          modeId,
          carrier,
          expectedDelivery,
          sdgOverrideFlag
        } = body;
        if (!origin || !dest || origin === dest || !AppState.nodes[origin] || !AppState.nodes[dest]) {
          return sendJson(res, 400, { error: 'Origin and destination branches must both be chosen and different.' });
        }
        const parsedQty = parseInt(qty, 10);
        if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedQty > 5000) {
          return sendJson(res, 400, { error: 'Quantity must be between 1 and 5000 reams.' });
        }
        const created = dbLayer.createOrderTx(AppState, {
          origin,
          dest,
          qty: parsedQty,
          productType,
          product: product || paperType,
          skuId,
          modeId,
          carrier: carrier || 'Dunder Fleet Express',
          expectedDelivery,
          sdgOverrideFlag: Boolean(sdgOverrideFlag)
        });
        AppState.addLog(
          `Dispatched <strong>${created.id}</strong> (${parsedQty} ${created.product}) via ${created.modeLabel || 'Truck'} from ${AppState.nodes[origin].name} to ${AppState.nodes[dest].name}.${sdgOverrideFlag ? ' [Carbon Override]' : ''}`,
          sdgOverrideFlag ? 'delay' : 'info'
        );
        const toast = {
          title: 'Shipment Dispatched',
          message: `${created.id} created (${created.product} → ${AppState.nodes[dest].name}).`,
          type: 'info'
        };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 201, { shipment: created, snapshot });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    const poolMatch = urlPath.match(/^\/api\/shipments\/([^/]+)\/pool$/);
    if (req.method === 'POST' && poolMatch) {
      try {
        const parentShipmentId = decodeURIComponent(poolMatch[1]);
        const body = await readJsonBody(req);
        const parsedQty = parseInt(body.qty, 10);
        if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
          return sendJson(res, 400, { error: 'Valid positive quantity is required for pooling.' });
        }
        const result = dbLayer.poolOrderTx(AppState, parentShipmentId, {
          qty: parsedQty,
          productType: body.productType,
          product: body.product || body.paperType,
          skuId: body.skuId,
          sdgOverrideFlag: Boolean(body.sdgOverrideFlag)
        });
        const s = result.shipment;
        AppState.addLog(
          `Pooled +${parsedQty} ${body.product || s.product} onto <strong>${s.id}</strong> (${result.co2Saved} kg CO₂ saved).`,
          'reroute'
        );
        const toast = {
          title: `Pooled with ${s.id}`,
          message: `Consolidated +${parsedQty} reams and saved ${result.co2Saved} kg CO₂.`,
          type: 'reroute'
        };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { shipment: s, co2Saved: result.co2Saved, snapshot, toast });
      } catch (err) {
        const code = /not found/i.test(err.message) ? 404 : 400;
        return sendJson(res, code, { error: err.message });
      }
    }

    const statusMatch = urlPath.match(/^\/api\/shipments\/([^/]+)\/status$/);
    if (req.method === 'POST' && statusMatch) {
      try {
        const shipmentId = decodeURIComponent(statusMatch[1]);
        const body = await readJsonBody(req);
        const allowedStatuses = new Set([
          ...DM.STATUS_LIST.filter((s) => s !== 'All'),
          'Scheduled'
        ]);
        if (!allowedStatuses.has(body.status)) {
          return sendJson(res, 400, { error: 'Invalid status value.' });
        }
        if (body.cityId && !AppState.nodes[body.cityId]) {
          return sendJson(res, 400, { error: 'Invalid current city node.' });
        }
        const updated = dbLayer.updateStatusTx(AppState, shipmentId, body.status, body.cityId || null);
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

    if (req.method === 'POST' && urlPath === '/api/restock') {
      try {
        const body = await readJsonBody(req);
        const { branchId, productType, product, skuId, stockOnHand, deliveryDays, safetyDays } = body;
        if (!branchId || !AppState.nodes[branchId] || (!product && !skuId)) {
          return sendJson(res, 400, { error: 'Valid destination branch and product are required.' });
        }
        dbLayer.upsertRestockItem(AppState, {
          branchId,
          productType: productType || 'Paper & Office Supplies',
          product: String(product || '').trim(),
          skuId,
          stockOnHand: Math.max(0, parseInt(stockOnHand, 10) || 0),
          deliveryDays: Math.max(1, parseInt(deliveryDays, 10) || 2),
          safetyDays: Math.max(0, parseInt(safetyDays, 10) || 2)
        });
        AppState.addLog(`Restock threshold saved for <strong>${product || skuId}</strong> at ${AppState.nodes[branchId].name}.`, 'info');
        const toast = { title: 'Stock Count Saved', message: `${product || skuId} at ${AppState.nodes[branchId].name} updated.`, type: 'info' };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && urlPath === '/api/restock/usage') {
      try {
        const body = await readJsonBody(req);
        const qtyUsed = parseInt(body.qtyUsed, 10);
        if (!body.restockId || !Number.isFinite(qtyUsed) || qtyUsed <= 0) {
          return sendJson(res, 400, { error: 'Restock item and positive usage quantity (> 0) are required.' });
        }
        const logged = dbLayer.logRestockUsage(AppState, body.restockId, qtyUsed, body.loggedDate);
        if (!logged) {
          return sendJson(res, 404, { error: 'Restock item not found.' });
        }
        AppState.addLog(`Logged usage of <strong>${qtyUsed}</strong> units for ${body.restockId.replace('::', ' @ ')}.`, 'info');
        const toast = { title: 'Usage Logged', message: `Updated average daily usage (${logged.avgDaily}/day).`, type: 'info' };
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && urlPath === '/api/disruption') {
      const candidates = AppState.shipments.filter(
        (s) => s.status === 'In Transit' || s.status === 'Scheduled' || s.status === 'Dispatched'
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

    if (req.method === 'POST' && urlPath === '/api/policies') {
      try {
        const body = await readJsonBody(req);
        const policies = dbLayer.updatePoliciesTx(AppState, body || {});
        if (
          AppState.lastMemoDecision &&
          (String(AppState.lastMemoDecision.meta?.matchedRule || '').startsWith('policy_priority_') ||
            String(AppState.lastMemoDecision.action_taken || '').includes('operational policy priority'))
        ) {
          AppState.lastMemoDecision = null;
        }
        AppState.addLog(
          `Policies updated: <b>${policies.priority}</b> priority, cap ₹${policies.maxBudgetPerTransfer} / ${policies.carbonCapKg} kg CO₂.`,
          'reroute'
        );
        const toast = stampToast({ title: 'Policies Updated', message: `Priority: ${policies.priority} · CO₂ Cap: ${policies.carbonCapKg} kg.`, type: 'info' });
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { policies, snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && urlPath === '/api/warehouse/rebalance') {
      try {
        const body = await readJsonBody(req);
        const alerts = AppState.inventoryAlerts || DM.computeInventoryAlerts(AppState, AppState.policies);
        const targetAlert = (body.alertKey && alerts.find((a) => a.alertKey === body.alertKey)) || alerts[0];
        if (!targetAlert) {
          return sendJson(res, 400, { error: 'No active low-stock or run-out alerts require rebalancing.' });
        }
        const plan = targetAlert.rebalancePlan;
        if (!plan) {
          return sendJson(res, 400, { error: `No branch holds sufficient surplus above safety buffer for ${targetAlert.product}.` });
        }
        const suppliers = Array.isArray(AppState.suppliers) ? AppState.suppliers : [];
        const trustedCarrier = (suppliers.find((s) => s.trustTier === 'Trusted') || { name: 'Dunder Fleet Express' }).name;
        const created = dbLayer.createOrderTx(AppState, {
          origin: plan.originId,
          dest: targetAlert.branchId,
          qty: targetAlert.qtyRecommended,
          productType: targetAlert.productType,
          product: targetAlert.product,
          skuId: targetAlert.skuId,
          modeId: plan.route.modeId,
          carrier: trustedCarrier,
          alternatePath: plan.route.path,
          sdgOverrideFlag: false
        });
        dbLayer.evaluateInventoryAlertsTx(AppState, Date.now());
        AppState.addLog(
          `Auto-Rebalance <strong>${created.id}</strong>: ${targetAlert.qtyRecommended} ${targetAlert.product} from ${plan.originName} → ${targetAlert.branchName} (${plan.route.pathLabels.join(' → ')}).`,
          'reroute'
        );
        const toast = stampToast({ title: 'Auto-Rebalance Dispatched', message: `${created.id}: ${plan.originName} → ${targetAlert.branchName}`, type: 'reroute' });
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 201, { shipment: created, plan, snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    const applyRouteMatch = urlPath.match(/^\/api\/shipments\/([^/]+)\/apply-route$/);
    if (req.method === 'POST' && applyRouteMatch) {
      try {
        const shipmentId = decodeURIComponent(applyRouteMatch[1]);
        const body = await readJsonBody(req);
        const result = dbLayer.applyOptimizedRouteTx(AppState, shipmentId, { routePlan: body.routePlan });
        AppState.addLog(
          `<strong>${shipmentId}</strong> route optimized: ${result.routePlan.pathLabels.join(' → ')} (${result.routePlan.modeLabel}, ${result.routePlan.deltaCo2Kg >= 0 ? '+' : ''}${result.routePlan.deltaCo2Kg} kg CO₂).`,
          'reroute'
        );
        const toast = stampToast({
          title: `Route Applied (${shipmentId})`,
          message: `${result.routePlan.pathLabels.join(' → ')} · ${result.routePlan.deltaCo2Kg} kg CO₂ delta`,
          type: 'reroute'
        });
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { ...result, snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && (urlPath === '/memo' || urlPath === '/api/memo')) {
      try {
        const startMs = Date.now();
        const body = await readJsonBody(req);
        const memo = String(body.memo || '').trim();
        const validation = DM.validateMemoInput(memo, AppState);

        if (!validation.valid) {
          const latencyMs = Math.max(1, Date.now() - startMs);
          const ignoredCard = {
            status: 'ignored',
            provider: 'Ignored',
            reason: validation.reason,
            thought: 'Input rejected by relevance guardrail before invoking AI.',
            action_taken: 'None (ignored — no state changed).',
            affected_branches: [],
            sdg_delta: {},
            trace: [`Ignored memo "${memo}": ${validation.reason}`],
            meta: {
              latencyMs,
              matchedRule: 'relevance_guardrail',
              fallbackReason: 'Rejected at pre-LLM supply-chain relevance guardrail.'
            }
          };
          AppState.lastMemoDecision = ignoredCard;
          const toast = { title: 'Memo Ignored', message: validation.reason, type: 'info' };
          const snapshot = AppState.getSnapshot();
          return sendJson(res, 200, { ...ignoredCard, snapshot, toast });
        }

        const sdgSnapBefore = DM.computeSdgBreakdown(AppState);
        const beforeMetrics = {
          sdg9: Number(sdgSnapBefore.sdg9.scorePct ?? 0),
          sdg12: Number(sdgSnapBefore.sdg12.total ?? 0),
          sdg13: Number(sdgSnapBefore.sdg13.totalKg ?? 0)
        };

        let decision = null;
        const fallbackNotes = [];
        // 1. Optional Gemini primary -> Groq fallback -> Deterministic Rule-Based Fallback
        const geminiKey = process.env.GEMINI_API_KEY;
        const groqKey = process.env.GROQ_API_KEY;
        const summaryPrompt = `You are the Dunder Mifflin Supply Chain Agent. Policies: ${JSON.stringify(AppState.policies)}. Alerts: ${JSON.stringify((AppState.inventoryAlerts || []).slice(0, 4).map((a) => ({ branch: a.branchId, product: a.product, daysLeft: a.daysUntilRunout })))}. Shipments: ${JSON.stringify(AppState.shipments.slice(0, 8).map((s) => ({ id: s.id, origin: s.origin, dest: s.dest, status: s.status, carrier: s.carrier })))}. Memo: "${memo}". CRITICAL RULE: If the memo is gibberish or unrelated to Dunder Mifflin shipments, inventory, suppliers, policies, or routes, return ONLY JSON {"status":"ignored","reason":"${DM.MEMO_IGNORE_REASON}","thought":"Memo is unrelated to supply chain operations.","action_taken":"None","affected_branches":[],"sdg_delta":{}} and take NO action. Otherwise return ONLY JSON with keys: status ("executed"), thought, action_taken, affected_branches (array of branch ids), sdg_delta (object with sdg9, sdg12, sdg13).`;

        if (geminiKey && typeof fetch === 'function') {
          try {
            const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ contents: [{ parts: [{ text: summaryPrompt }] }] })
            });
            if (gRes.ok) {
              const gJson = await gRes.json();
              const text = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
              const m = text.match(/\{[\s\S]*\}/);
              if (m) {
                const parsed = JSON.parse(m[0]);
                if (parsed.status === 'ignored') {
                  decision = {
                    status: 'ignored',
                    provider: 'Ignored',
                    matchedRule: 'llm_relevance_guardrail',
                    fallbackReason: 'Gemini classified memo as unrelated to supply-chain operations.',
                    reason: parsed.reason || DM.MEMO_IGNORE_REASON,
                    thought: parsed.thought || 'Gemini classified memo as unrelated to supply chain operations.',
                    action_taken: 'None (ignored — no state changed).',
                    affected_branches: [],
                    sdg_delta: {},
                    execution: { type: 'none' },
                    trace: ['Gemini returned status=ignored; no mutation executed.']
                  };
                } else {
                  const fallbackExec = DM.interpretMemoOffline(memo, AppState);
                  decision = {
                    ...fallbackExec,
                    ...parsed,
                    status: 'executed',
                    provider: 'Gemini',
                    matchedRule: parsed.matched_rule || fallbackExec.matchedRule || 'gemini_llm_intent',
                    fallbackReason: null,
                    execution: fallbackExec.status === 'ignored' ? { type: 'none' } : fallbackExec.execution
                  };
                }
              } else {
                fallbackNotes.push('Gemini response did not contain valid JSON.');
              }
            } else {
              fallbackNotes.push(`Gemini HTTP ${gRes.status}.`);
            }
          } catch (gErr) {
            fallbackNotes.push(`Gemini request failed (${gErr.message || 'network'}).`);
          }
        } else {
          fallbackNotes.push('GEMINI_API_KEY not configured.');
        }

        if (!decision && groqKey && typeof fetch === 'function') {
          try {
            const qRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
              body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [{ role: 'user', content: summaryPrompt }],
                temperature: 0.1
              })
            });
            if (qRes.ok) {
              const qJson = await qRes.json();
              const text = qJson?.choices?.[0]?.message?.content || '';
              const m = text.match(/\{[\s\S]*\}/);
              if (m) {
                const parsed = JSON.parse(m[0]);
                if (parsed.status === 'ignored') {
                  decision = {
                    status: 'ignored',
                    provider: 'Ignored',
                    matchedRule: 'llm_relevance_guardrail',
                    fallbackReason: `Groq fallback (${fallbackNotes.join(' ')}) classified memo as unrelated.`,
                    reason: parsed.reason || DM.MEMO_IGNORE_REASON,
                    thought: parsed.thought || 'Groq classified memo as unrelated to supply chain operations.',
                    action_taken: 'None (ignored — no state changed).',
                    affected_branches: [],
                    sdg_delta: {},
                    execution: { type: 'none' },
                    trace: ['Groq returned status=ignored; no mutation executed.']
                  };
                } else {
                  const fallbackExec = DM.interpretMemoOffline(memo, AppState);
                  decision = {
                    ...fallbackExec,
                    ...parsed,
                    status: 'executed',
                    provider: 'Groq',
                    matchedRule: parsed.matched_rule || fallbackExec.matchedRule || 'groq_llm_intent',
                    fallbackReason: fallbackNotes.join(' ') || 'Switched to Groq fallback.',
                    execution: fallbackExec.status === 'ignored' ? { type: 'none' } : fallbackExec.execution
                  };
                }
              } else {
                fallbackNotes.push('Groq response did not contain valid JSON.');
              }
            } else {
              fallbackNotes.push(`Groq HTTP ${qRes.status}.`);
            }
          } catch (qErr) {
            fallbackNotes.push(`Groq request failed (${qErr.message || 'network'}).`);
          }
        } else if (!decision) {
          fallbackNotes.push('GROQ_API_KEY not configured.');
        }

        if (!decision) {
          decision = DM.interpretMemoOffline(memo, AppState);
          decision.fallbackReason = `${fallbackNotes.join(' ')} Executed deterministic rule-based engine.`.trim();
        }

        if (decision.status === 'ignored') {
          const latencyMs = Math.max(1, Date.now() - startMs);
          const ignoredCard = {
            status: 'ignored',
            provider: 'Ignored',
            reason: decision.reason || DM.MEMO_IGNORE_REASON,
            thought: decision.thought || 'Memo did not match an actionable supply chain instruction.',
            action_taken: 'None (ignored — no state changed).',
            affected_branches: [],
            sdg_delta: {},
            trace: decision.trace || [],
            meta: {
              latencyMs,
              matchedRule: decision.matchedRule || 'relevance_guardrail',
              fallbackReason: decision.fallbackReason || 'Input lacked an actionable supply-chain entity or intent.'
            }
          };
          AppState.lastMemoDecision = ignoredCard;
          const toast = { title: 'Memo Ignored', message: ignoredCard.reason, type: 'info' };
          const snapshot = AppState.getSnapshot();
          return sendJson(res, 200, { ...ignoredCard, snapshot, toast });
        }

        // Execute constraint-checked DB transaction atomically
        const exec = decision.execution || { type: 'none' };
        if (exec.type === 'apply_route' && exec.shipmentId) {
          dbLayer.applyOptimizedRouteTx(AppState, exec.shipmentId, { routePlan: exec.routePlan });
        } else if (exec.type === 'rebalance' && exec.origin && exec.dest) {
          const suppliers = Array.isArray(AppState.suppliers) ? AppState.suppliers : [];
          const trustedCarrier = (suppliers.find((s) => s.trustTier === 'Trusted') || { name: 'Dunder Fleet Express' }).name;
          dbLayer.createOrderTx(AppState, {
            origin: exec.origin,
            dest: exec.dest,
            qty: exec.qty,
            productType: exec.productType,
            product: exec.product,
            skuId: exec.skuId,
            modeId: exec.modeId,
            carrier: trustedCarrier,
            alternatePath: exec.alternatePath
          });
          dbLayer.evaluateInventoryAlertsTx(AppState, Date.now());
        } else if (exec.type === 'policy' && exec.patch) {
          dbLayer.updatePoliciesTx(AppState, exec.patch);
        }

        const sdgSnapAfter = DM.computeSdgBreakdown(AppState);
        const afterMetrics = {
          sdg9: Number(sdgSnapAfter.sdg9.scorePct ?? 0),
          sdg12: Number(sdgSnapAfter.sdg12.total ?? 0),
          sdg13: Number(sdgSnapAfter.sdg13.totalKg ?? 0)
        };
        const latencyMs = Math.max(1, Date.now() - startMs);

        const cleanCard = {
          status: 'executed',
          provider: decision.provider || 'Fallback (Rule-based)',
          thought: decision.thought,
          action_taken: decision.action_taken,
          affected_branches: decision.affected_branches || [],
          sdg_delta: decision.sdg_delta || {},
          trace: decision.trace || [],
          meta: {
            latencyMs,
            matchedRule: decision.matchedRule || 'rule_engine',
            fallbackReason: decision.fallbackReason ?? null,
            sdgComparison: {
              before: beforeMetrics,
              after: afterMetrics
            }
          }
        };
        AppState.lastMemoDecision = cleanCard;
        AppState.addLog(`CP4 Agent [${cleanCard.provider}]: ${cleanCard.action_taken}`, 'reroute');
        const toast = stampToast({ title: 'CP4 Agent Executed', message: cleanCard.action_taken, type: 'reroute' });
        const snapshot = AppState.getSnapshot();
        broadcastSse('snapshot', { snapshot, toast });
        return sendJson(res, 200, { ...cleanCard, snapshot, toast });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && urlPath === '/api/reset') {
      dbLayer.resetDatabase(AppState);
      AppState.lastMemoDecision = null;
      AppState.logs = [];
      seedBootLogs();
      const snapshot = AppState.getSnapshot();
      const toast = stampToast({ title: 'Baseline Reset', message: 'Restored initial shipments and stock.', type: 'info' });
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
    try {
      const now = Date.now();
      const events = AppState.stepSimulation(now);
      events.forEach((ev) => AppState.addLog(ev.message, ev.type));
      dbLayer.applySimulationEventsTx(AppState, events);
      const firedAlerts = dbLayer.evaluateInventoryAlertsTx(AppState, now);
      firedAlerts.forEach((a) => {
        AppState.addLog(
          `ALERT: <strong>${a.product}</strong> at ${a.branchName} (${a.daysUntilRunout ?? '0'}d left) — auto-rebalance available from ${a.rebalancePlan ? a.rebalancePlan.originName : 'reserve'}.`,
          'delay'
        );
      });
      const alertEvent = events.find((e) => e.type === 'missing');
      const toast = alertEvent
        ? { title: 'Watchdog Alert!', message: `${alertEvent.id} missed GPS heartbeat.`, type: 'missing' }
        : firedAlerts.length > 0
          ? { title: 'Smart Warehouse Alert', message: `${firedAlerts[0].product} low at ${firedAlerts[0].branchName}.`, type: 'delay' }
          : null;
      broadcastSse('tick', { snapshot: AppState.getSnapshot(), toast });
    } catch {
      try {
        dbLayer.loadIntoAppState(AppState);
      } catch {
        // Ignore recovery failure on closed DB
      }
    }
  }, tickIntervalMs);

  const keepAliveHandle = setInterval(() => {
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(': keepalive\n\n');
      }
    }
  }, 15000);

  if (process.env.VERCEL) {
    if (typeof tickHandle.unref === 'function') tickHandle.unref();
    if (typeof keepAliveHandle.unref === 'function') keepAliveHandle.unref();
  }

  server.on('close', () => {
    clearInterval(tickHandle);
    clearInterval(keepAliveHandle);
    for (const client of sseClients) {
      if (!client.writableEnded) client.end();
    }
    sseClients.clear();
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    try {
      dbLayer.db.close();
    } catch {
      // Ignore already closed DB
    }
  });

  server.keepAliveTimeout = 2000;
  return server;
}

let vercelServer = null;

function requestHandler(req, res) {
  if (!vercelServer) {
    vercelServer = createTelemetryServer();
  }
  return vercelServer.emit('request', req, res);
}

if (!process.env.VERCEL && require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createTelemetryServer();
  server.listen(port, () => {
    console.log(`Dunder Mifflin Command Center listening at http://localhost:${port}`);
  });
}

requestHandler.createTelemetryServer = createTelemetryServer;
requestHandler.resolveDatabasePath = resolveDatabasePath;
module.exports = requestHandler;
