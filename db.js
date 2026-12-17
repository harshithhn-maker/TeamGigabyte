const { DatabaseSync } = require('node:sqlite');

function computeRestockMetrics(item, shipments) {
  const incomingShipments = shipments.filter(
    (s) =>
      s.status !== 'Delivered' &&
      s.dest === item.branchId &&
      s.product.toLowerCase() === item.product.toLowerCase()
  );
  const incomingQty = incomingShipments.reduce((sum, s) => sum + (s.qty || 0), 0);

  const avgDaily = Number(item.avgDailyUsage || 0);
  const stockOnHand = Number(item.stockOnHand || 0);
  const deliveryDays = Math.max(1, Number(item.deliveryDays || 2));
  const safetyDays = Math.max(0, Number(item.safetyDays || 2));

  let daysUntilRunout = null;
  let runOutDate = 'No usage logged';
  if (avgDaily > 0) {
    daysUntilRunout = Number((stockOnHand / avgDaily).toFixed(1));
    const ms = Date.now() + daysUntilRunout * 86400000;
    runOutDate = new Date(ms).toISOString().slice(0, 10);
  }

  const targetStock = Math.ceil(avgDaily * (deliveryDays + safetyDays));
  const projectedTotal = stockOnHand + incomingQty;
  const suggestedOrderQty = avgDaily > 0 ? Math.max(0, targetStock - projectedTotal) : 0;

  let recommendation = 'Healthy';
  let speedUpShipmentId = null;

  if (avgDaily > 0) {
    if (daysUntilRunout <= deliveryDays && incomingQty > 0) {
      recommendation = `Speed up incoming shipment (${incomingShipments[0].id})`;
      speedUpShipmentId = incomingShipments[0].id;
    } else if (suggestedOrderQty > 0) {
      recommendation = `Order ${suggestedOrderQty} units`;
    } else if (daysUntilRunout <= deliveryDays + safetyDays && incomingQty > 0) {
      recommendation = `Monitor / Speed up ${incomingShipments[0].id}`;
      speedUpShipmentId = incomingShipments[0].id;
    }
  }

  return {
    ...item,
    incomingQty,
    daysUntilRunout,
    runOutDate,
    suggestedOrderQty,
    recommendation,
    speedUpShipmentId
  };
}

function initDatabase(dbPath, seedConfig) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Inspect existing shipments table (supports upgrading legacy paper-version DB)
  const existingTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name);

  if (!existingTables.includes('shipments')) {
    db.exec(`
      CREATE TABLE shipments (
        id TEXT PRIMARY KEY,
        product_type TEXT NOT NULL,
        product TEXT NOT NULL,
        cargo TEXT NOT NULL,
        qty INTEGER NOT NULL,
        origin TEXT NOT NULL,
        dest TEXT NOT NULL,
        carrier TEXT NOT NULL,
        status TEXT NOT NULL,
        progress REAL NOT NULL DEFAULT 0.04,
        eta TEXT NOT NULL,
        expected_delivery TEXT NOT NULL,
        current_city TEXT NOT NULL,
        last_update TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        speed_kmh INTEGER NOT NULL DEFAULT 0,
        heading TEXT NOT NULL DEFAULT 'N 0°',
        silent_drop INTEGER NOT NULL DEFAULT 0,
        last_heartbeat INTEGER NOT NULL,
        heartbeat_lost INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
    `);
  } else {
    // Auto-upgrade older paper-version shipments schema
    const cols = db.prepare('PRAGMA table_info(shipments)').all().map((c) => c.name);
    const additions = [
      ['product_type', "TEXT NOT NULL DEFAULT 'Paper & Office Supplies'"],
      ['product', "TEXT NOT NULL DEFAULT 'A4 Standard'"],
      ['cargo', "TEXT NOT NULL DEFAULT ''"],
      ['qty', 'INTEGER NOT NULL DEFAULT 100'],
      ['carrier', "TEXT NOT NULL DEFAULT 'Dunder Fleet Express'"],
      ['progress', 'REAL NOT NULL DEFAULT 0.25'],
      ['eta', "TEXT NOT NULL DEFAULT '1h 30m'"],
      ['expected_delivery', "TEXT NOT NULL DEFAULT ''"],
      ['current_city', "TEXT NOT NULL DEFAULT ''"],
      ['last_update', "TEXT NOT NULL DEFAULT ''"],
      ['lat', 'REAL NOT NULL DEFAULT 12.9716'],
      ['lng', 'REAL NOT NULL DEFAULT 77.5946'],
      ['speed_kmh', 'INTEGER NOT NULL DEFAULT 0'],
      ['heading', "TEXT NOT NULL DEFAULT 'N 0°'"],
      ['silent_drop', 'INTEGER NOT NULL DEFAULT 0'],
      ['last_heartbeat', 'INTEGER NOT NULL DEFAULT 0'],
      ['heartbeat_lost', 'INTEGER NOT NULL DEFAULT 0'],
      ['created_at', 'INTEGER NOT NULL DEFAULT 0']
    ];
    for (const [col, def] of additions) {
      if (!cols.includes(col)) {
        db.exec(`ALTER TABLE shipments ADD COLUMN ${col} ${def};`);
      }
    }

    // Migrate legacy column names / paper cargo text if present
    const rows = db.prepare('SELECT * FROM shipments').all();
    const defaultDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const now = Date.now();

    const updateLegacy = db.prepare(`
      UPDATE shipments SET
        product_type = ?,
        product = ?,
        cargo = ?,
        qty = ?,
        origin = ?,
        dest = ?,
        current_city = ?,
        expected_delivery = ?,
        lat = ?,
        lng = ?,
        heading = ?,
        last_heartbeat = ?,
        last_update = ?,
        created_at = ?
      WHERE id = ?
    `);

    for (const r of rows) {
      const originId = seedConfig.NETWORK_NODES[r.origin] ? r.origin : 'central';
      const destId = seedConfig.NETWORK_NODES[r.dest || r.destination]
        ? (r.dest || r.destination)
        : 'mysuru';
      const parsedQty = Number(r.qty || r.reams || 100);
      const cargoStr = r.cargo || `${parsedQty} ${r.product || 'A4 Standard'}`;
      let pType = r.product_type || 'Paper & Office Supplies';
      let prod = r.product;
      if (!prod || prod === 'A4 Standard') {
        const match = cargoStr.match(/Reams\s+(.+)$/i);
        prod = match ? match[1].trim() : cargoStr || 'A4 Standard';
      }
      if (!r.product_type) {
        pType = 'Paper & Office Supplies';
      }
      const geo = seedConfig.computeGeoPosition(originId, destId, Number(r.progress ?? 0.25));
      const city =
        r.current_city ||
        (r.status === 'Delivered'
          ? seedConfig.NETWORK_NODES[destId].name
          : seedConfig.NETWORK_NODES[originId].name);

      updateLegacy.run(
        pType,
        prod,
        cargoStr,
        parsedQty,
        originId,
        destId,
        city,
        r.expected_delivery || defaultDate,
        Number(r.lat || geo.lat),
        Number(r.lng || geo.lng),
        r.heading || seedConfig.computeHeading(originId, destId),
        Number(r.last_heartbeat || now),
        r.last_update || seedConfig.formatTime(),
        Number(r.created_at || now),
        r.id
      );
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS nodes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short TEXT NOT NULL,
      x INTEGER NOT NULL,
      y INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      stock INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracking_history (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id TEXT NOT NULL,
      progress REAL NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      speed_kmh INTEGER NOT NULL DEFAULT 0,
      city TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      time TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restock_items (
      id TEXT PRIMARY KEY,
      branch_id TEXT NOT NULL,
      product_type TEXT NOT NULL,
      product TEXT NOT NULL,
      stock_on_hand INTEGER NOT NULL DEFAULT 0,
      delivery_days INTEGER NOT NULL DEFAULT 2,
      safety_days INTEGER NOT NULL DEFAULT 2,
      avg_daily_usage REAL NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restock_id TEXT NOT NULL,
      qty_used INTEGER NOT NULL,
      logged_date TEXT NOT NULL,
      logged_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Seed nodes if empty
  const nodeCount = db.prepare('SELECT COUNT(*) AS cnt FROM nodes').get().cnt;
  if (nodeCount === 0) {
    const insertNode = db.prepare(`
      INSERT INTO nodes (id, name, short, x, y, lat, lng, stock, capacity, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const n of Object.values(seedConfig.NETWORK_NODES)) {
      insertNode.run(n.id, n.name, n.short, n.x, n.y, n.lat, n.lng, n.stock, n.capacity, n.role);
    }
  }

  // Seed shipments if brand new DB
  const shipCount = db.prepare('SELECT COUNT(*) AS cnt FROM shipments').get().cnt;
  if (shipCount === 0) {
    const insertShip = db.prepare(`
      INSERT INTO shipments (
        id, product_type, product, cargo, qty, origin, dest, carrier, status,
        progress, eta, expected_delivery, current_city, last_update,
        lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertHist = db.prepare(`
      INSERT INTO tracking_history (shipment_id, progress, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = Date.now();
    seedConfig.INITIAL_SHIPMENTS.forEach((s, idx) => {
      insertShip.run(
        s.id,
        s.productType,
        s.product,
        s.cargo,
        s.qty,
        s.origin,
        s.dest,
        s.carrier,
        s.status,
        s.progress,
        s.eta,
        s.expectedDelivery,
        s.currentCity,
        s.lastUpdate,
        s.lat,
        s.lng,
        s.speedKmh,
        s.heading,
        s.silentDrop ? 1 : 0,
        s.lastHeartbeat,
        s.heartbeatLost ? 1 : 0,
        now - idx * 1000
      );
      for (const b of s.breadcrumbs || []) {
        insertHist.run(
          s.id,
          b.progress,
          b.lat,
          b.lng,
          b.speedKmh || 0,
          b.city || s.currentCity,
          b.status,
          b.time
        );
      }
    });
  } else {
    // Ensure migrated shipments have at least one tracking_history entry
    const missingHist = db
      .prepare(
        `SELECT s.* FROM shipments s
         LEFT JOIN tracking_history h ON s.id = h.shipment_id
         WHERE h.shipment_id IS NULL`
      )
      .all();
    const insertHist = db.prepare(`
      INSERT INTO tracking_history (shipment_id, progress, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of missingHist) {
      insertHist.run(
        s.id,
        s.progress,
        s.lat,
        s.lng,
        s.speed_kmh || 0,
        s.current_city || '',
        s.status,
        s.last_update || seedConfig.formatTime()
      );
    }
  }

  // Ensure app_meta defaults
  const ensureMeta = db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)');
  ensureMeta.run('nextIdNum', '107');
  ensureMeta.run('unitsRebalanced', '1450');
  ensureMeta.run('co2SavedKg', '312');

  // Auto-discover restock items from shipment destinations
  function syncRestockFromShipments() {
    const rows = db.prepare('SELECT DISTINCT dest, product_type, product FROM shipments').all();
    const insertRestock = db.prepare(`
      INSERT OR IGNORE INTO restock_items
        (id, branch_id, product_type, product, stock_on_hand, delivery_days, safety_days, avg_daily_usage, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    for (const r of rows) {
      const restockId = `${r.dest}::${r.product}`;
      const existing = db.prepare('SELECT id FROM restock_items WHERE id = ?').get(restockId);
      if (!existing) {
        const seedDefault = (seedConfig.INITIAL_RESTOCK_DEFAULTS || {})[restockId] || {
          stockOnHand: 35,
          deliveryDays: 2,
          safetyDays: 2,
          avgDailyUsage: 10
        };
        insertRestock.run(
          restockId,
          r.dest,
          r.product_type,
          r.product,
          seedDefault.stockOnHand,
          seedDefault.deliveryDays,
          seedDefault.safetyDays,
          seedDefault.avgDailyUsage,
          now
        );
      }
    }
  }
  syncRestockFromShipments();

  function loadIntoAppState(appState) {
    const nodeRows = db.prepare('SELECT * FROM nodes').all();
    const nodes = {};
    for (const n of nodeRows) {
      nodes[n.id] = { ...n };
    }
    appState.nodes = nodes;

    const shipRows = db.prepare('SELECT * FROM shipments ORDER BY created_at DESC').all();
    const histStmt = db.prepare(
      'SELECT progress, lat, lng, speed_kmh, city, status, time FROM tracking_history WHERE shipment_id = ? ORDER BY seq DESC LIMIT 18'
    );

    appState.shipments = shipRows.map((r) => ({
      id: r.id,
      productType: r.product_type,
      product: r.product,
      cargo: r.cargo,
      qty: r.qty,
      origin: r.origin,
      dest: r.dest,
      carrier: r.carrier,
      status: r.status,
      progress: r.progress,
      eta: r.eta,
      expectedDelivery: r.expected_delivery,
      currentCity: r.current_city,
      lastUpdate: r.last_update,
      lat: r.lat,
      lng: r.lng,
      speedKmh: r.speed_kmh,
      heading: r.heading,
      silentDrop: Boolean(r.silent_drop),
      lastHeartbeat: r.last_heartbeat,
      heartbeatLost: Boolean(r.heartbeat_lost),
      breadcrumbs: histStmt.all(r.id).map((h) => ({
        progress: h.progress,
        lat: h.lat,
        lng: h.lng,
        speedKmh: h.speed_kmh,
        city: h.city,
        status: h.status,
        time: h.time
      }))
    }));

    const metaRows = db.prepare('SELECT key, value FROM app_meta').all();
    const meta = Object.fromEntries(metaRows.map((m) => [m.key, m.value]));
    appState.nextIdNum = Math.max(
      Number(meta.nextIdNum || 107),
      ...appState.shipments.map((s) => {
        const m = s.id.match(/(\d+)$/);
        return m ? Number(m[1]) + 1 : 107;
      })
    );
    appState.unitsRebalanced = Number(meta.unitsRebalanced || 1450);
    appState.co2SavedKg = Number(meta.co2SavedKg || 312);

    syncRestockFromShipments();
    const restockRows = db.prepare('SELECT * FROM restock_items ORDER BY branch_id, product').all();
    appState.restockItems = restockRows.map((r) =>
      computeRestockMetrics(
        {
          id: r.id,
          branchId: r.branch_id,
          productType: r.product_type,
          product: r.product,
          stockOnHand: r.stock_on_hand,
          deliveryDays: r.delivery_days,
          safetyDays: r.safety_days,
          avgDailyUsage: r.avg_daily_usage
        },
        appState.shipments
      )
    );
  }

  function saveAppState(appState) {
    db.exec('BEGIN');
    try {
      const upsertNode = db.prepare(
        'UPDATE nodes SET stock = ? WHERE id = ?'
      );
      for (const n of Object.values(appState.nodes)) {
        upsertNode.run(n.stock, n.id);
      }

      const upsertShip = db.prepare(`
        INSERT INTO shipments (
          id, product_type, product, cargo, qty, origin, dest, carrier, status,
          progress, eta, expected_delivery, current_city, last_update,
          lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          product_type = excluded.product_type,
          product = excluded.product,
          cargo = excluded.cargo,
          qty = excluded.qty,
          origin = excluded.origin,
          dest = excluded.dest,
          carrier = excluded.carrier,
          status = excluded.status,
          progress = excluded.progress,
          eta = excluded.eta,
          expected_delivery = excluded.expected_delivery,
          current_city = excluded.current_city,
          last_update = excluded.last_update,
          lat = excluded.lat,
          lng = excluded.lng,
          speed_kmh = excluded.speed_kmh,
          heading = excluded.heading,
          silent_drop = excluded.silent_drop,
          last_heartbeat = excluded.last_heartbeat,
          heartbeat_lost = excluded.heartbeat_lost
      `);

      const now = Date.now();
      appState.shipments.forEach((s, idx) => {
        upsertShip.run(
          s.id,
          s.productType,
          s.product,
          s.cargo,
          s.qty,
          s.origin,
          s.dest,
          s.carrier,
          s.status,
          s.progress,
          s.eta,
          s.expectedDelivery || '',
          s.currentCity || '',
          s.lastUpdate,
          s.lat,
          s.lng,
          s.speedKmh || 0,
          s.heading || 'N 0°',
          s.silentDrop ? 1 : 0,
          s.lastHeartbeat || now,
          s.heartbeatLost ? 1 : 0,
          now - idx
        );
      });

      const upsertMeta = db.prepare(
        'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      );
      upsertMeta.run('nextIdNum', String(appState.nextIdNum));
      upsertMeta.run('unitsRebalanced', String(appState.unitsRebalanced));
      upsertMeta.run('co2SavedKg', String(appState.co2SavedKg));

      syncRestockFromShipments();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function appendTrackingHistory(shipmentId, entry) {
    db.prepare(`
      INSERT INTO tracking_history (shipment_id, progress, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      shipmentId,
      entry.progress,
      entry.lat,
      entry.lng,
      entry.speedKmh || 0,
      entry.city || '',
      entry.status,
      entry.time
    );
  }

  function upsertRestockItem({ branchId, productType, product, stockOnHand, deliveryDays, safetyDays }) {
    const id = `${branchId}::${product}`;
    const existing = db.prepare('SELECT avg_daily_usage FROM restock_items WHERE id = ?').get(id);
    const avgDaily = existing ? existing.avg_daily_usage : 0;
    db.prepare(`
      INSERT INTO restock_items (id, branch_id, product_type, product, stock_on_hand, delivery_days, safety_days, avg_daily_usage, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        stock_on_hand = excluded.stock_on_hand,
        delivery_days = excluded.delivery_days,
        safety_days = excluded.safety_days,
        updated_at = excluded.updated_at
    `).run(id, branchId, productType, product, stockOnHand, deliveryDays, safetyDays, avgDaily, Date.now());
  }

  function logRestockUsage(restockId, qtyUsed, loggedDate) {
    const item = db.prepare('SELECT * FROM restock_items WHERE id = ?').get(restockId);
    if (!item) return null;

    const used = Number(qtyUsed);
    if (!Number.isFinite(used) || used <= 0) {
      throw new Error('Usage quantity must be a positive number.');
    }

    const dateStr = loggedDate || new Date().toISOString().slice(0, 10);
    db.prepare('INSERT INTO usage_logs (restock_id, qty_used, logged_date, logged_at) VALUES (?, ?, ?, ?)').run(
      restockId,
      used,
      dateStr,
      Date.now()
    );

    const stats = db
      .prepare('SELECT SUM(qty_used) AS total, COUNT(DISTINCT logged_date) AS days FROM usage_logs WHERE restock_id = ?')
      .get(restockId);
    const avgDaily = stats && stats.days > 0 ? Number((stats.total / stats.days).toFixed(1)) : used;

    db.prepare('UPDATE restock_items SET avg_daily_usage = ?, updated_at = ? WHERE id = ?').run(
      avgDaily,
      Date.now(),
      restockId
    );
    return { stockOnHand: Number(item.stock_on_hand), avgDaily };
  }

  function resetDatabase(appState) {
    db.exec('DELETE FROM tracking_history; DELETE FROM shipments; DELETE FROM nodes; DELETE FROM restock_items; DELETE FROM usage_logs; DELETE FROM app_meta;');
    const insertNode = db.prepare(`
      INSERT INTO nodes (id, name, short, x, y, lat, lng, stock, capacity, role)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const n of Object.values(seedConfig.NETWORK_NODES)) {
      insertNode.run(n.id, n.name, n.short, n.x, n.y, n.lat, n.lng, n.stock, n.capacity, n.role);
    }

    const insertShip = db.prepare(`
      INSERT INTO shipments (
        id, product_type, product, cargo, qty, origin, dest, carrier, status,
        progress, eta, expected_delivery, current_city, last_update,
        lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertHist = db.prepare(`
      INSERT INTO tracking_history (shipment_id, progress, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    seedConfig.INITIAL_SHIPMENTS.forEach((s, idx) => {
      insertShip.run(
        s.id,
        s.productType,
        s.product,
        s.cargo,
        s.qty,
        s.origin,
        s.dest,
        s.carrier,
        s.status,
        s.progress,
        s.eta,
        s.expectedDelivery,
        s.currentCity,
        s.lastUpdate,
        s.lat,
        s.lng,
        s.speedKmh,
        s.heading,
        s.silentDrop ? 1 : 0,
        s.lastHeartbeat,
        s.heartbeatLost ? 1 : 0,
        now - idx * 1000
      );
      for (const b of s.breadcrumbs || []) {
        insertHist.run(
          s.id,
          b.progress,
          b.lat,
          b.lng,
          b.speedKmh || 0,
          b.city || s.currentCity,
          b.status,
          b.time
        );
      }
    });
    const ensureMeta = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)');
    ensureMeta.run('nextIdNum', '107');
    ensureMeta.run('unitsRebalanced', '1450');
    ensureMeta.run('co2SavedKg', '312');

    syncRestockFromShipments();
    loadIntoAppState(appState);
  }

  return {
    db,
    computeRestockMetrics,
    loadIntoAppState,
    saveAppState,
    appendTrackingHistory,
    upsertRestockItem,
    logRestockUsage,
    syncRestockFromShipments,
    resetDatabase
  };
}

module.exports = { initDatabase, computeRestockMetrics };
