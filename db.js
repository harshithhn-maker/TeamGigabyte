const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function loadPoliciesYamlFile(seedConfig) {
  const defaults = seedConfig.normalizePolicies(seedConfig.DEFAULT_POLICIES || {});
  try {
    const yamlPath = path.join(__dirname, 'policies.yaml');
    if (!fs.existsSync(yamlPath)) return defaults;
    const raw = fs.readFileSync(yamlPath, 'utf8');
    const parsed = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = trimmed.slice(0, colonIdx).trim();
      let val = trimmed.slice(colonIdx + 1).trim();
      if (val === 'true') val = true;
      else if (val === 'false') val = false;
      else if (val !== '' && !Number.isNaN(Number(val))) val = Number(val);
      parsed[key] = val;
    }
    return seedConfig.normalizePolicies(parsed);
  } catch {
    return defaults;
  }
}

function computeRestockMetrics(item, shipments) {
  const incomingShipments = shipments.filter((s) => {
    if (s.status === 'Delivered' || s.dest !== item.branchId) return false;
    if (Array.isArray(s.items) && s.items.length > 0) {
      return s.items.some(
        (it) => it.skuId === item.skuId || String(it.product || '').toLowerCase() === item.product.toLowerCase()
      );
    }
    return s.skuId === item.skuId || String(s.product || '').toLowerCase() === item.product.toLowerCase();
  });

  const incomingQty = incomingShipments.reduce((sum, s) => {
    if (Array.isArray(s.items) && s.items.length > 0) {
      const matchSum = s.items
        .filter((it) => it.skuId === item.skuId || String(it.product || '').toLowerCase() === item.product.toLowerCase())
        .reduce((m, it) => m + Number(it.qtyReams || 0), 0);
      return sum + matchSum;
    }
    return sum + Number(s.qty || 0);
  }, 0);

  const avgDaily = Number(item.avgDailyUsage || 0);
  const stockOnHand = Number(item.stockOnHand || 0);
  const deliveryDays = Math.max(1, Number(item.leadDays ?? item.deliveryDays ?? 2));
  const safetyDays = Math.max(0, Number(item.safetyDays ?? 2));

  let daysUntilRunout = null;
  let runOutDate = 'No usage logged';
  if (avgDaily > 0) {
    daysUntilRunout = Number((stockOnHand / avgDaily).toFixed(1));
    runOutDate = new Date(Date.now() + daysUntilRunout * 86400000).toISOString().slice(0, 10);
  }

  const targetStock = Math.ceil(avgDaily * (deliveryDays + safetyDays));
  const projectedTotal = stockOnHand + incomingQty;
  const suggestedOrderQty = avgDaily > 0 ? Math.max(0, targetStock - projectedTotal) : 0;

  let recommendation = 'Healthy';
  let speedUpShipmentId = null;
  let speedUpShipmentEta = null;

  if (avgDaily > 0) {
    const leadShip = incomingShipments[0];
    if (leadShip && (daysUntilRunout <= deliveryDays || daysUntilRunout <= deliveryDays + safetyDays)) {
      speedUpShipmentId = leadShip.id;
      const etaDate = leadShip.expectedDelivery || '';
      let deltaTag = '';
      if (etaDate && runOutDate !== 'No usage logged') {
        const diffDays = Math.round((new Date(etaDate).getTime() - new Date(runOutDate).getTime()) / 86400000);
        if (diffDays > 0) {
          deltaTag = `(+${diffDays}d late)`;
        } else if (leadShip.status === 'Delayed') {
          deltaTag = `(Delayed ${leadShip.eta || ''})`.trim();
        } else if (leadShip.status === 'Missing Anomaly') {
          deltaTag = '(GPS Lost)';
        } else if (leadShip.eta) {
          deltaTag = `(${leadShip.eta})`;
        }
      } else if (leadShip.eta) {
        deltaTag = `(${leadShip.eta})`;
      }
      speedUpShipmentEta = etaDate ? `${etaDate}${deltaTag ? ' ' + deltaTag : ''}` : String(leadShip.eta || leadShip.status);
      recommendation = `Speed up incoming shipment · ${leadShip.id} · ETA ${speedUpShipmentEta}`;
    } else if (suggestedOrderQty > 0) {
      recommendation = `Order ${suggestedOrderQty} units`;
    }
  }

  return {
    ...item,
    deliveryDays,
    leadDays: deliveryDays,
    incomingQty,
    daysUntilRunout,
    runOutDate,
    suggestedOrderQty,
    recommendation,
    speedUpShipmentId,
    speedUpShipmentEta
  };
}

function createNormalizedSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      branch_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short TEXT NOT NULL,
      type TEXT NOT NULL,
      x INTEGER NOT NULL,
      y INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      max_capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Online'
    );

    CREATE TABLE IF NOT EXISTS products (
      sku_id TEXT PRIMARY KEY,
      product_type TEXT NOT NULL,
      name TEXT NOT NULL,
      weight_kg_per_ream REAL NOT NULL DEFAULT 2.5
    );

    CREATE TABLE IF NOT EXISTS transport_modes (
      mode_id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      capacity_reams INTEGER NOT NULL,
      speed_kmh INTEGER NOT NULL,
      cost_per_km REAL NOT NULL,
      co2_factor_kg_per_tkm REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS branch_inventory (
      branch_id TEXT NOT NULL,
      sku_id TEXT NOT NULL,
      stock_on_hand INTEGER NOT NULL DEFAULT 0,
      avg_daily_usage REAL NOT NULL DEFAULT 0,
      lead_days INTEGER NOT NULL DEFAULT 2,
      safety_days INTEGER NOT NULL DEFAULT 2,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (branch_id, sku_id),
      FOREIGN KEY (branch_id) REFERENCES branches(branch_id) ON DELETE CASCADE,
      FOREIGN KEY (sku_id) REFERENCES products(sku_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      supplier_id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      total_shipments INTEGER NOT NULL DEFAULT 0,
      delivered_on_time INTEGER NOT NULL DEFAULT 0,
      delayed_count INTEGER NOT NULL DEFAULT 0,
      missing_anomaly_count INTEGER NOT NULL DEFAULT 0,
      on_time_rate_pct REAL NOT NULL DEFAULT 100,
      avg_delay_hrs REAL NOT NULL DEFAULT 0,
      reliability_score INTEGER NOT NULL DEFAULT 100,
      trust_tier TEXT NOT NULL DEFAULT 'Trusted',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shipments (
      shipment_id TEXT PRIMARY KEY,
      origin_id TEXT NOT NULL,
      dest_id TEXT NOT NULL,
      mode_id TEXT NOT NULL,
      supplier_id TEXT NULL,
      carrier TEXT NOT NULL,
      status TEXT NOT NULL,
      progress_pct REAL NOT NULL DEFAULT 4,
      departure_time TEXT NOT NULL,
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
      is_pooled INTEGER NOT NULL DEFAULT 0,
      parent_pool_id TEXT NULL,
      alternate_path TEXT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (origin_id) REFERENCES branches(branch_id),
      FOREIGN KEY (dest_id) REFERENCES branches(branch_id),
      FOREIGN KEY (mode_id) REFERENCES transport_modes(mode_id),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
      FOREIGN KEY (parent_pool_id) REFERENCES shipments(shipment_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS shipment_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id TEXT NOT NULL,
      sku_id TEXT NOT NULL,
      qty_reams INTEGER NOT NULL,
      sdg_override_flag INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (shipment_id) REFERENCES shipments(shipment_id) ON DELETE CASCADE,
      FOREIGN KEY (sku_id) REFERENCES products(sku_id)
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id TEXT NOT NULL,
      sku_id TEXT NOT NULL,
      qty_used INTEGER NOT NULL,
      logged_date TEXT NOT NULL,
      logged_at INTEGER NOT NULL,
      FOREIGN KEY (branch_id) REFERENCES branches(branch_id) ON DELETE CASCADE,
      FOREIGN KEY (sku_id) REFERENCES products(sku_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id TEXT NULL,
      shipment_id TEXT NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      co2_delta_kg REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (branch_id) REFERENCES branches(branch_id) ON DELETE SET NULL,
      FOREIGN KEY (shipment_id) REFERENCES shipments(shipment_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tracking_history (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      shipment_id TEXT NOT NULL,
      progress_pct REAL NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      speed_kmh INTEGER NOT NULL DEFAULT 0,
      city TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      time TEXT NOT NULL,
      FOREIGN KEY (shipment_id) REFERENCES shipments(shipment_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alert_states (
      alert_key TEXT PRIMARY KEY,
      branch_id TEXT NOT NULL,
      sku_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'healthy',
      last_fired_at INTEGER NOT NULL DEFAULT 0,
      resolved_at INTEGER NULL
    );
  `);
}

function seedReferenceData(db, seedConfig) {
  const upsertBranch = db.prepare(`
    INSERT INTO branches (branch_id, name, short, type, x, y, lat, lng, max_capacity, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(branch_id) DO NOTHING
  `);
  for (const n of Object.values(seedConfig.NETWORK_NODES)) {
    upsertBranch.run(n.id, n.name, n.short, n.role, n.x, n.y, n.lat, n.lng, n.capacity, 'Online');
  }

  const upsertProduct = db.prepare(`
    INSERT INTO products (sku_id, product_type, name, weight_kg_per_ream)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(sku_id) DO NOTHING
  `);
  for (const p of Object.values(seedConfig.PRODUCTS_BY_SKU)) {
    upsertProduct.run(p.skuId, p.productType, p.name, p.weightKgPerReam || 2.5);
  }

  const upsertMode = db.prepare(`
    INSERT INTO transport_modes (mode_id, label, capacity_reams, speed_kmh, cost_per_km, co2_factor_kg_per_tkm)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(mode_id) DO UPDATE SET
      label = excluded.label,
      capacity_reams = excluded.capacity_reams,
      speed_kmh = excluded.speed_kmh,
      cost_per_km = excluded.cost_per_km,
      co2_factor_kg_per_tkm = excluded.co2_factor_kg_per_tkm
  `);
  for (const m of Object.values(seedConfig.TRANSPORT_MODES)) {
    upsertMode.run(m.modeId, m.label, m.capacityReams, m.speedKmh, m.costPerKm, m.co2FactorKgPerTkm);
  }

  const upsertSupplier = db.prepare(`
    INSERT INTO suppliers (
      supplier_id, name, total_shipments, delivered_on_time, delayed_count,
      missing_anomaly_count, on_time_rate_pct, avg_delay_hrs, reliability_score,
      trust_tier, updated_at
    ) VALUES (?, ?, 0, 0, 0, 0, 100, 0, 100, 'Trusted', ?)
    ON CONFLICT(supplier_id) DO NOTHING
  `);
  const now = Date.now();
  for (const sup of seedConfig.DEFAULT_SUPPLIERS || []) {
    upsertSupplier.run(sup.supplierId, sup.name, now);
  }
}

function ensureSuppliersUpgrade(db, seedConfig) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS suppliers (
      supplier_id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      total_shipments INTEGER NOT NULL DEFAULT 0,
      delivered_on_time INTEGER NOT NULL DEFAULT 0,
      delayed_count INTEGER NOT NULL DEFAULT 0,
      missing_anomaly_count INTEGER NOT NULL DEFAULT 0,
      on_time_rate_pct REAL NOT NULL DEFAULT 100,
      avg_delay_hrs REAL NOT NULL DEFAULT 0,
      reliability_score INTEGER NOT NULL DEFAULT 100,
      trust_tier TEXT NOT NULL DEFAULT 'Trusted',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS alert_states (
      alert_key TEXT PRIMARY KEY,
      branch_id TEXT NOT NULL,
      sku_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'healthy',
      last_fired_at INTEGER NOT NULL DEFAULT 0,
      resolved_at INTEGER NULL
    );
  `);
  const cols = db.prepare('PRAGMA table_info(shipments)').all().map((c) => c.name);
  if (!cols.includes('supplier_id')) {
    db.exec('ALTER TABLE shipments ADD COLUMN supplier_id TEXT NULL REFERENCES suppliers(supplier_id);');
  }
  if (!cols.includes('alternate_path')) {
    db.exec('ALTER TABLE shipments ADD COLUMN alternate_path TEXT NULL;');
  }
  const now = Date.now();
  const upsertSup = db.prepare(`
    INSERT INTO suppliers (
      supplier_id, name, total_shipments, delivered_on_time, delayed_count,
      missing_anomaly_count, on_time_rate_pct, avg_delay_hrs, reliability_score,
      trust_tier, updated_at
    ) VALUES (?, ?, 0, 0, 0, 0, 100, 0, 100, 'Trusted', ?)
    ON CONFLICT(name) DO NOTHING
  `);
  for (const sup of seedConfig.DEFAULT_SUPPLIERS || []) {
    upsertSup.run(sup.supplierId, sup.name, now);
  }
  const existingCarriers = db.prepare('SELECT DISTINCT carrier FROM shipments').all();
  for (const row of existingCarriers) {
    const carrierName = String(row.carrier || 'Dunder Fleet Express').trim();
    const sid = seedConfig.resolveSupplierId(carrierName);
    upsertSup.run(sid, carrierName, now);
    db.prepare('UPDATE shipments SET supplier_id = ? WHERE carrier = ? AND supplier_id IS NULL').run(sid, row.carrier);
  }
}

function initDatabase(dbPath, seedConfig) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');

  const existingTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name);

  const isAlready3NF =
    existingTables.includes('branches') &&
    existingTables.includes('products') &&
    existingTables.includes('transport_modes') &&
    existingTables.includes('branch_inventory') &&
    existingTables.includes('shipment_items') &&
    existingTables.includes('audit_events');

  if (!isAlready3NF) {
    // Capture any legacy data (CP1 paper-only OR CP2 flat tables) before migrating cleanly to 3NF
    let legacyShipments = [];
    let legacyNodes = [];
    let legacyRestock = [];
    let legacyUsage = [];
    let legacyHistory = [];
    let legacyMeta = [];

    if (existingTables.includes('shipments')) {
      legacyShipments = db.prepare('SELECT * FROM shipments').all();
    }
    if (existingTables.includes('nodes')) {
      legacyNodes = db.prepare('SELECT * FROM nodes').all();
    }
    if (existingTables.includes('restock_items')) {
      legacyRestock = db.prepare('SELECT * FROM restock_items').all();
    }
    if (existingTables.includes('usage_logs')) {
      legacyUsage = db.prepare('SELECT * FROM usage_logs').all();
    }
    if (existingTables.includes('tracking_history')) {
      legacyHistory = db.prepare('SELECT * FROM tracking_history').all();
    }
    if (existingTables.includes('app_meta')) {
      legacyMeta = db.prepare('SELECT * FROM app_meta').all();
    }

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const oldTbl of [
        'tracking_history',
        'usage_logs',
        'restock_items',
        'shipment_items',
        'audit_events',
        'branch_inventory',
        'shipments',
        'nodes',
        'app_meta'
      ]) {
        if (existingTables.includes(oldTbl)) {
          db.exec(`DROP TABLE IF EXISTS ${oldTbl};`);
        }
      }

      createNormalizedSchema(db);
      seedReferenceData(db, seedConfig);

      // Update branch capacities/stocks if legacy nodes existed
      if (legacyNodes.length > 0) {
        const updateBranch = db.prepare('UPDATE branches SET max_capacity = ? WHERE branch_id = ?');
        for (const ln of legacyNodes) {
          if (seedConfig.NETWORK_NODES[ln.id]) {
            updateBranch.run(Number(ln.capacity || seedConfig.NETWORK_NODES[ln.id].capacity), ln.id);
          }
        }
      }

      const now = Date.now();
      const defaultDate = new Date(now + 86400000).toISOString().slice(0, 10);

      if (legacyShipments.length > 0) {
        const insertShip = db.prepare(`
          INSERT INTO shipments (
            shipment_id, origin_id, dest_id, mode_id, carrier, status, progress_pct,
            departure_time, eta, expected_delivery, current_city, last_update,
            lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost,
            is_pooled, parent_pool_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
        `);
        const insertItem = db.prepare(`
          INSERT INTO shipment_items (shipment_id, sku_id, qty_reams, sdg_override_flag)
          VALUES (?, ?, ?, 0)
        `);
        const insertProd = db.prepare(`
          INSERT OR IGNORE INTO products (sku_id, product_type, name, weight_kg_per_ream)
          VALUES (?, ?, ?, 2.5)
        `);

        const migratedIds = new Set();
        legacyShipments.forEach((r, idx) => {
          const sid = r.shipment_id || r.id;
          const originId = seedConfig.NETWORK_NODES[r.origin_id || r.origin]
            ? (r.origin_id || r.origin)
            : 'central';
          const destId = seedConfig.NETWORK_NODES[r.dest_id || r.dest || r.destination]
            ? (r.dest_id || r.dest || r.destination)
            : 'mysuru';
          const parsedQty = Math.max(1, Number(r.qty || r.reams || 100));
          const cargoStr = r.cargo || `${parsedQty} ${r.product || 'A4 Standard Reams'}`;
          let prodName = r.product;
          if (!prodName) {
            const m = cargoStr.match(/Reams\s+(.+)$/i);
            prodName = m ? m[1].trim() : 'A4 Standard Reams';
          }
          const prodType = r.product_type || 'Paper & Office Supplies';
          const skuId = seedConfig.resolveSku(prodName, prodType);
          const prodDef = seedConfig.PRODUCTS_BY_SKU[skuId];
          insertProd.run(skuId, prodDef ? prodDef.productType : prodType, prodDef ? prodDef.name : prodName);

          const rawProgress = Number(r.progress_pct ?? (r.progress != null ? r.progress * 100 : 25));
          const progressPct = rawProgress <= 1 ? Math.round(rawProgress * 1000) / 10 : rawProgress;
          const geo = seedConfig.computeGeoPosition(originId, destId, progressPct / 100);
          const modeId = seedConfig.TRANSPORT_MODES[r.mode_id] ? r.mode_id : 'medium_truck';
          const city =
            r.current_city ||
            (r.status === 'Delivered'
              ? seedConfig.NETWORK_NODES[destId].name
              : seedConfig.NETWORK_NODES[originId].name);

          insertShip.run(
            sid,
            originId,
            destId,
            modeId,
            r.carrier || 'Dunder Fleet Express',
            r.status || 'In Transit',
            progressPct,
            r.departure_time || r.last_update || seedConfig.formatTime(),
            r.eta || '1h 30m',
            r.expected_delivery || defaultDate,
            city,
            r.last_update || seedConfig.formatTime(),
            Number(r.lat || geo.lat),
            Number(r.lng || geo.lng),
            Number(r.speed_kmh || 0),
            r.heading || seedConfig.computeHeading(originId, destId),
            Number(r.silent_drop || 0),
            Number(r.last_heartbeat || now),
            Number(r.heartbeat_lost || 0),
            Number(r.created_at || now - idx * 1000)
          );
          insertItem.run(sid, skuId, parsedQty);
          migratedIds.add(sid);
        });

        // Restore tracking history or backfill initial entry
        const insertHist = db.prepare(`
          INSERT INTO tracking_history (shipment_id, progress_pct, lat, lng, speed_kmh, city, status, time)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const histByShip = new Set();
        for (const h of legacyHistory) {
          if (!migratedIds.has(h.shipment_id)) continue;
          const pct = h.progress_pct != null ? h.progress_pct : Number(h.progress || 0) * 100;
          insertHist.run(
            h.shipment_id,
            pct,
            h.lat,
            h.lng,
            h.speed_kmh || 0,
            h.city || '',
            h.status,
            h.time
          );
          histByShip.add(h.shipment_id);
        }
        for (const sid of migratedIds) {
          if (!histByShip.has(sid)) {
            const s = db.prepare('SELECT * FROM shipments WHERE shipment_id = ?').get(sid);
            insertHist.run(sid, s.progress_pct, s.lat, s.lng, s.speed_kmh, s.current_city, s.status, s.last_update);
          }
        }

        // Migrate legacy restock_items -> branch_inventory
        const upsertInv = db.prepare(`
          INSERT INTO branch_inventory (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(branch_id, sku_id) DO UPDATE SET
            stock_on_hand = excluded.stock_on_hand,
            avg_daily_usage = excluded.avg_daily_usage,
            lead_days = excluded.lead_days,
            safety_days = excluded.safety_days
        `);
        for (const lr of legacyRestock) {
          if (!seedConfig.NETWORK_NODES[lr.branch_id]) continue;
          const skuId = seedConfig.resolveSku(lr.product, lr.product_type);
          const prodDef = seedConfig.PRODUCTS_BY_SKU[skuId];
          insertProd.run(skuId, prodDef ? prodDef.productType : (lr.product_type || 'Paper & Office Supplies'), prodDef ? prodDef.name : lr.product);
          upsertInv.run(
            lr.branch_id,
            skuId,
            Number(lr.stock_on_hand || 0),
            Number(lr.avg_daily_usage || 0),
            Math.max(1, Number(lr.delivery_days || 2)),
            Math.max(0, Number(lr.safety_days || 2)),
            Number(lr.updated_at || now)
          );
        }

        // Seed central warehouse base stock if not set in legacyRestock
        seedBranchBaseInventory(db, seedConfig, true);

        // Migrate legacy usage_logs
        const insertUsage = db.prepare(`
          INSERT INTO usage_logs (branch_id, sku_id, qty_used, logged_date, logged_at)
          VALUES (?, ?, ?, ?, ?)
        `);
        for (const lu of legacyUsage) {
          const [bId, pName] = String(lu.restock_id || '').split('::');
          if (!seedConfig.NETWORK_NODES[bId] || !pName) continue;
          const skuId = seedConfig.resolveSku(pName);
          insertUsage.run(bId, skuId, Number(lu.qty_used || 1), lu.logged_date, Number(lu.logged_at || now));
        }

        // Restore app_meta
        const upsertMeta = db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)');
        for (const m of legacyMeta) {
          upsertMeta.run(m.key, m.value);
        }
        upsertMeta.run('schemaVersion', '3NF-1');

        db.prepare(`
          INSERT INTO audit_events (branch_id, shipment_id, event_type, message, co2_delta_kg, created_at)
          VALUES (NULL, NULL, 'migration', ?, 0, ?)
        `).run(`Upgraded ${migratedIds.size} legacy shipment(s) to normalized 3NF schema.`, now);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  db.exec('PRAGMA foreign_keys = ON;');
  ensureSuppliersUpgrade(db, seedConfig);
  seedReferenceData(db, seedConfig);

  // If brand-new 3NF database (no shipments yet), seed initial Karnataka shipments & inventory atomically
  const shipCount = db.prepare('SELECT COUNT(*) AS cnt FROM shipments').get().cnt;
  if (shipCount === 0) {
    seedFreshDatabase(db, seedConfig);
  }

  function ensureMetaDefaults() {
    const ensureMeta = db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)');
    ensureMeta.run('nextIdNum', '107');
    ensureMeta.run('unitsRebalanced', '1450');
    ensureMeta.run('co2SavedKg', '312');
    ensureMeta.run('schemaVersion', '3NF-1');
  }
  ensureMetaDefaults();

  function syncBranchInventoryFromShipments() {
    const rows = db
      .prepare(
        `SELECT DISTINCT s.dest_id AS branch_id, si.sku_id, p.name AS product_name
         FROM shipments s
         JOIN shipment_items si ON s.shipment_id = si.shipment_id
         JOIN products p ON si.sku_id = p.sku_id`
      )
      .all();
    const insertInv = db.prepare(`
      INSERT OR IGNORE INTO branch_inventory
        (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const now = Date.now();
    for (const r of rows) {
      const defKey = `${r.branch_id}::${r.product_name}`;
      const def = (seedConfig.INITIAL_RESTOCK_DEFAULTS || {})[defKey] || {
        stockOnHand: 35,
        deliveryDays: 2,
        safetyDays: 2,
        avgDailyUsage: 10
      };
      insertInv.run(r.branch_id, r.sku_id, def.stockOnHand, def.avgDailyUsage, def.deliveryDays, def.safetyDays, now);
    }
  }
  syncBranchInventoryFromShipments();

  function syncSuppliersFromShipments() {
    const rows = db
      .prepare('SELECT shipment_id AS id, carrier, status, eta, expected_delivery AS expectedDelivery FROM shipments')
      .all();
    const scorecard = seedConfig.computeSupplierScorecard(rows);
    const now = Date.now();
    const upsertSup = db.prepare(`
      INSERT INTO suppliers (
        supplier_id, name, total_shipments, delivered_on_time, delayed_count,
        missing_anomaly_count, on_time_rate_pct, avg_delay_hrs, reliability_score,
        trust_tier, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(supplier_id) DO UPDATE SET
        name = excluded.name,
        total_shipments = excluded.total_shipments,
        delivered_on_time = excluded.delivered_on_time,
        delayed_count = excluded.delayed_count,
        missing_anomaly_count = excluded.missing_anomaly_count,
        on_time_rate_pct = excluded.on_time_rate_pct,
        avg_delay_hrs = excluded.avg_delay_hrs,
        reliability_score = excluded.reliability_score,
        trust_tier = excluded.trust_tier,
        updated_at = excluded.updated_at
    `);
    for (const sup of scorecard) {
      upsertSup.run(
        sup.supplierId,
        sup.name,
        sup.totalShipments,
        sup.deliveredOnTime,
        sup.delayedCount,
        sup.missingAnomalyCount,
        sup.onTimeRatePct === null || sup.onTimeRatePct === undefined ? -1 : sup.onTimeRatePct,
        sup.avgDelayHrs,
        sup.reliabilityScore,
        sup.trustTier,
        now
      );
    }
  }
  syncSuppliersFromShipments();

  function getBranchTotalStock(branchId) {
    const row = db
      .prepare('SELECT COALESCE(SUM(stock_on_hand), 0) AS total FROM branch_inventory WHERE branch_id = ?')
      .get(branchId);
    return Number(row ? row.total : 0);
  }

  function deductOriginStock(originId, skuId, qty) {
    const totalAvail = getBranchTotalStock(originId);
    if (qty > totalAvail) {
      const branch = db.prepare('SELECT name FROM branches WHERE branch_id = ?').get(originId);
      throw new Error(
        `Insufficient stock at ${branch ? branch.name : originId}: requested ${qty} reams, available ${totalAvail} reams.`
      );
    }
    const now = Date.now();
    const skuRow = db
      .prepare('SELECT stock_on_hand FROM branch_inventory WHERE branch_id = ? AND sku_id = ?')
      .get(originId, skuId);

    let remaining = qty;
    if (skuRow && skuRow.stock_on_hand > 0) {
      const take = Math.min(remaining, skuRow.stock_on_hand);
      db.prepare('UPDATE branch_inventory SET stock_on_hand = stock_on_hand - ?, updated_at = ? WHERE branch_id = ? AND sku_id = ?').run(
        take,
        now,
        originId,
        skuId
      );
      remaining -= take;
    }

    if (remaining > 0) {
      const otherRows = db
        .prepare('SELECT sku_id, stock_on_hand FROM branch_inventory WHERE branch_id = ? AND stock_on_hand > 0 ORDER BY stock_on_hand DESC')
        .all(originId);
      for (const r of otherRows) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, r.stock_on_hand);
        db.prepare('UPDATE branch_inventory SET stock_on_hand = stock_on_hand - ?, updated_at = ? WHERE branch_id = ? AND sku_id = ?').run(
          take,
          now,
          originId,
          r.sku_id
        );
        remaining -= take;
      }
    }
  }

  function creditDestStock(destId, items) {
    const now = Date.now();
    const upsert = db.prepare(`
      INSERT INTO branch_inventory (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at)
      VALUES (?, ?, ?, 0, 2, 2, ?)
      ON CONFLICT(branch_id, sku_id) DO UPDATE SET
        stock_on_hand = stock_on_hand + excluded.stock_on_hand,
        updated_at = excluded.updated_at
    `);
    for (const it of items) {
      upsert.run(destId, it.skuId, Number(it.qtyReams || 0), now);
    }
  }

  function appendAudit(branchId, shipmentId, eventType, message, co2DeltaKg = 0) {
    db.prepare(`
      INSERT INTO audit_events (branch_id, shipment_id, event_type, message, co2_delta_kg, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(branchId || null, shipmentId || null, eventType, message, Number(co2DeltaKg || 0), Date.now());
  }

  function appendTrackingHistory(shipmentId, entry) {
    const pct = entry.progress_pct != null ? entry.progress_pct : Number(entry.progress || 0) * 100;
    db.prepare(`
      INSERT INTO tracking_history (shipment_id, progress_pct, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      shipmentId,
      pct,
      entry.lat,
      entry.lng,
      entry.speedKmh || 0,
      entry.city || '',
      entry.status,
      entry.time
    );
  }

  function loadIntoAppState(appState) {
    const branchRows = db.prepare('SELECT * FROM branches').all();
    const nodes = {};
    for (const b of branchRows) {
      nodes[b.branch_id] = {
        id: b.branch_id,
        name: b.name,
        short: b.short,
        x: b.x,
        y: b.y,
        lat: b.lat,
        lng: b.lng,
        stock: getBranchTotalStock(b.branch_id),
        capacity: b.max_capacity,
        role: b.type,
        status: b.status
      };
    }
    appState.nodes = nodes;

    const modeRows = db.prepare('SELECT * FROM transport_modes').all();
    const modesMap = {};
    for (const m of modeRows) {
      modesMap[m.mode_id] = {
        modeId: m.mode_id,
        label: m.label,
        capacityReams: m.capacity_reams,
        speedKmh: m.speed_kmh,
        costPerKm: m.cost_per_km,
        co2FactorKgPerTkm: m.co2_factor_kg_per_tkm
      };
    }
    appState.transportModes = modesMap;

    const shipRows = db.prepare('SELECT * FROM shipments ORDER BY created_at DESC').all();
    const itemStmt = db.prepare(`
      SELECT si.*, p.product_type, p.name AS product_name, p.weight_kg_per_ream
      FROM shipment_items si
      JOIN products p ON si.sku_id = p.sku_id
      WHERE si.shipment_id = ?
      ORDER BY si.id ASC
    `);
    const histStmt = db.prepare(
      'SELECT progress_pct, lat, lng, speed_kmh, city, status, time FROM tracking_history WHERE shipment_id = ? ORDER BY seq DESC LIMIT 18'
    );

    appState.shipments = shipRows.map((r) => {
      const items = itemStmt.all(r.shipment_id).map((it) => ({
        id: it.id,
        skuId: it.sku_id,
        productType: it.product_type,
        product: it.product_name,
        qtyReams: it.qty_reams,
        sdgOverrideFlag: Boolean(it.sdg_override_flag)
      }));
      const totalQty = items.reduce((sum, it) => sum + it.qtyReams, 0);
      const primaryItem = items[0] || {
        skuId: 'SKU-101',
        productType: 'Paper & Office Supplies',
        product: 'A4 Standard Reams',
        qtyReams: 0
      };
      const mode = modesMap[r.mode_id] || { modeId: r.mode_id, label: r.mode_id };
      const cargoLabel =
        items.length > 1
          ? `${totalQty} Reams (${items.length} pooled orders)`
          : `${totalQty} ${primaryItem.product}`;

      return {
        id: r.shipment_id,
        skuId: primaryItem.skuId,
        productType: primaryItem.productType,
        product: items.length > 1 ? `${primaryItem.product} +${items.length - 1}` : primaryItem.product,
        cargo: cargoLabel,
        qty: totalQty,
        items,
        origin: r.origin_id,
        dest: r.dest_id,
        modeId: r.mode_id,
        modeLabel: mode.label,
        isPooled: Boolean(r.is_pooled) || items.length > 1,
        parentPoolId: r.parent_pool_id || null,
        alternatePath: (() => {
          if (!r.alternate_path) return null;
          try {
            const parsed = JSON.parse(r.alternate_path);
            return Array.isArray(parsed) ? parsed : null;
          } catch {
            return null;
          }
        })(),
        carrier: r.carrier,
        status: r.status,
        progress: Number((r.progress_pct / 100).toFixed(4)),
        eta: r.eta,
        departureTime: r.departure_time,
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
        breadcrumbs: histStmt.all(r.shipment_id).map((h) => ({
          progress: Number((h.progress_pct / 100).toFixed(4)),
          lat: h.lat,
          lng: h.lng,
          speedKmh: h.speed_kmh,
          city: h.city,
          status: h.status,
          time: h.time
        }))
      };
    });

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
    appState.co2SavedKg = Number(Number(meta.co2SavedKg || 312).toFixed(1));
    let parsedPolicies = loadPoliciesYamlFile(seedConfig);
    if (meta.policiesJson) {
      try {
        parsedPolicies = seedConfig.normalizePolicies(JSON.parse(meta.policiesJson));
      } catch {
        // Fallback to policies.yaml
      }
    }
    appState.policies = parsedPolicies;

    syncBranchInventoryFromShipments();
    const invRows = db
      .prepare(
        `SELECT bi.*, p.product_type, p.name AS product_name
         FROM branch_inventory bi
         JOIN products p ON bi.sku_id = p.sku_id
         ORDER BY bi.branch_id, p.name`
      )
      .all();
    appState.restockItems = invRows.map((r) =>
      computeRestockMetrics(
        {
          id: `${r.branch_id}::${r.product_name}`,
          branchId: r.branch_id,
          skuId: r.sku_id,
          productType: r.product_type,
          product: r.product_name,
          stockOnHand: r.stock_on_hand,
          avgDailyUsage: r.avg_daily_usage,
          leadDays: r.lead_days,
          deliveryDays: r.lead_days,
          safetyDays: r.safety_days
        },
        appState.shipments
      )
    );

    appState.usageLogs = db
      .prepare(
        `SELECT ul.log_id, ul.branch_id, ul.sku_id, p.name AS product_name, ul.qty_used, ul.logged_date, ul.logged_at
         FROM usage_logs ul
         JOIN products p ON ul.sku_id = p.sku_id
         ORDER BY ul.logged_at DESC, ul.log_id DESC
         LIMIT 50`
      )
      .all()
      .map((u) => ({
        logId: u.log_id,
        branchId: u.branch_id,
        skuId: u.sku_id,
        product: u.product_name,
        qtyUsed: u.qty_used,
        loggedDate: u.logged_date,
        loggedAt: u.logged_at
      }));

    appState.auditEvents = db
      .prepare('SELECT * FROM audit_events ORDER BY event_id DESC LIMIT 60')
      .all()
      .map((e) => ({
        eventId: e.event_id,
        branchId: e.branch_id,
        shipmentId: e.shipment_id,
        eventType: e.event_type,
        message: e.message,
        co2DeltaKg: e.co2_delta_kg,
        createdAt: e.created_at,
        time: seedConfig.formatTime(new Date(e.created_at))
      }));

    appState.suppliers = db
      .prepare('SELECT * FROM suppliers ORDER BY reliability_score DESC, name ASC')
      .all()
      .map((sup) => {
        const completedShipments = sup.delivered_on_time + sup.delayed_count + sup.missing_anomaly_count;
        return {
          supplierId: sup.supplier_id,
          name: sup.name,
          totalShipments: sup.total_shipments,
          completedShipments,
          deliveredOnTime: sup.delivered_on_time,
          delayedCount: sup.delayed_count,
          missingAnomalyCount: sup.missing_anomaly_count,
          activeCount: Math.max(0, sup.total_shipments - completedShipments),
          onTimeRatePct: sup.on_time_rate_pct < 0 ? null : sup.on_time_rate_pct,
          avgDelayHrs: sup.avg_delay_hrs,
          reliabilityScore: sup.reliability_score,
          trustTier: sup.trust_tier,
          updatedAt: sup.updated_at
        };
      });

    appState.inventoryAlerts = seedConfig.computeInventoryAlerts(appState, appState.policies);
  }

  let txDepth = 0;

  function runTransaction(fn) {
    const isOuter = txDepth === 0;
    const spName = isOuter ? null : `dm_sp_${txDepth}`;
    txDepth += 1;
    db.exec(isOuter ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${spName}`);
    try {
      const result = fn();
      db.exec(isOuter ? 'COMMIT' : `RELEASE SAVEPOINT ${spName}`);
      return result;
    } catch (err) {
      try {
        db.exec(isOuter ? 'ROLLBACK' : `ROLLBACK TO SAVEPOINT ${spName}; RELEASE SAVEPOINT ${spName}`);
      } catch {
        // Ignore cleanup errors if transaction already rolled back
      }
      throw err;
    } finally {
      txDepth -= 1;
    }
  }

  function createOrderTx(appState, payload) {
    const {
      origin,
      dest,
      qty,
      productType,
      product,
      skuId,
      modeId,
      carrier,
      expectedDelivery,
      sdgOverrideFlag
    } = payload;

    const resolvedModeId = seedConfig.TRANSPORT_MODES[modeId] ? modeId : 'medium_truck';
    const mode = seedConfig.TRANSPORT_MODES[resolvedModeId];
    if (qty > mode.capacityReams) {
      throw new Error(
        `Quantity ${qty} reams exceeds ${mode.label} capacity (${mode.capacityReams} reams). Choose a higher-capacity mode or split the order.`
      );
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const targetDate = expectedDelivery || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (targetDate < todayStr) {
      throw new Error('Expected delivery date must be today or later.');
    }

    const resolvedSku = seedConfig.resolveSku(skuId || product, productType);
    const prodDef = seedConfig.PRODUCTS_BY_SKU[resolvedSku] || {
      skuId: resolvedSku,
      productType: productType || 'Paper & Office Supplies',
      name: product || 'A4 Standard Reams',
      weightKgPerReam: 2.5
    };

    const createdId = runTransaction(() => {
      db.prepare('INSERT OR IGNORE INTO products (sku_id, product_type, name, weight_kg_per_ream) VALUES (?, ?, ?, ?)').run(
        prodDef.skuId,
        prodDef.productType,
        prodDef.name,
        prodDef.weightKgPerReam || 2.5
      );

      deductOriginStock(origin, prodDef.skuId, qty);

      const metaRow = db.prepare("SELECT value FROM app_meta WHERE key = 'nextIdNum'").get();
      const nextNum = Number(metaRow ? metaRow.value : 107);
      const newId = `DM-${nextNum}`;
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('nextIdNum', ?)").run(String(nextNum + 1));

      const geo = seedConfig.computeGeoPosition(origin, dest, 0.04);
      const now = Date.now();
      const nowStr = seedConfig.formatTime(new Date(now));
      const originBranch = db.prepare('SELECT name FROM branches WHERE branch_id = ?').get(origin);
      const destBranch = db.prepare('SELECT name FROM branches WHERE branch_id = ?').get(dest);

      const distKm = seedConfig.computeDistanceKm(origin, dest);
      const etaMins = Math.max(15, Math.round((distKm / mode.speedKmh) * 60));
      const etaLabel = etaMins >= 60 ? `${Math.floor(etaMins / 60)}h ${etaMins % 60}m` : `${etaMins}m`;
      const carrierName = String(carrier || 'Dunder Fleet Express').trim();
      const supplierId = seedConfig.resolveSupplierId(carrierName);
      db.prepare(`
        INSERT INTO suppliers (supplier_id, name, total_shipments, delivered_on_time, delayed_count, missing_anomaly_count, on_time_rate_pct, avg_delay_hrs, reliability_score, trust_tier, updated_at)
        VALUES (?, ?, 0, 0, 0, 0, 100, 0, 100, 'Trusted', ?)
        ON CONFLICT(supplier_id) DO NOTHING
      `).run(supplierId, carrierName, now);

      db.prepare(`
        INSERT INTO shipments (
          shipment_id, origin_id, dest_id, mode_id, supplier_id, carrier, status, progress_pct,
          departure_time, eta, expected_delivery, current_city, last_update,
          lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost,
          is_pooled, parent_pool_id, alternate_path, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'Dispatched', 4, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, NULL, ?, ?)
      `).run(
        newId,
        origin,
        dest,
        mode.modeId,
        supplierId,
        carrierName,
        nowStr,
        etaLabel,
        targetDate,
        originBranch.name,
        nowStr,
        geo.lat,
        geo.lng,
        mode.speedKmh,
        seedConfig.computeHeading(origin, dest),
        now,
        Array.isArray(payload.alternatePath) ? JSON.stringify(payload.alternatePath) : null,
        now
      );

      db.prepare(`
        INSERT INTO shipment_items (shipment_id, sku_id, qty_reams, sdg_override_flag)
        VALUES (?, ?, ?, ?)
      `).run(newId, prodDef.skuId, qty, sdgOverrideFlag ? 1 : 0);

      appendTrackingHistory(newId, {
        progress_pct: 4,
        lat: geo.lat,
        lng: geo.lng,
        speedKmh: mode.speedKmh,
        city: originBranch.name,
        status: 'Dispatched',
        time: nowStr
      });

      const tripCo2 = seedConfig.computeCo2Kg(qty, distKm, mode.modeId, prodDef.weightKgPerReam);
      if (sdgOverrideFlag) {
        appendAudit(
          origin,
          newId,
          'override_carbon',
          `Carbon override on ${newId} (${mode.label}): dispatched ${qty} ${prodDef.name} to ${destBranch.name} (+${tripCo2} kg CO₂e).`,
          -tripCo2
        );
      } else {
        appendAudit(
          origin,
          newId,
          'dispatch',
          `Dispatched ${newId} (${qty} ${prodDef.name}) via ${mode.label} to ${destBranch.name} (${tripCo2} kg CO₂e).`,
          0
        );
      }

      syncBranchInventoryFromShipments();
      syncSuppliersFromShipments();
      return newId;
    });

    loadIntoAppState(appState);
    return appState.shipments.find((s) => s.id === createdId);
  }

  function poolOrderTx(appState, parentShipmentId, payload) {
    const { qty, productType, product, skuId, sdgOverrideFlag } = payload;
    const resolvedSku = seedConfig.resolveSku(skuId || product, productType);
    const prodDef = seedConfig.PRODUCTS_BY_SKU[resolvedSku] || {
      skuId: resolvedSku,
      productType: productType || 'Paper & Office Supplies',
      name: product || 'A4 Standard Reams',
      weightKgPerReam: 2.5
    };

    const savedCo2 = runTransaction(() => {
      const parent = db.prepare('SELECT * FROM shipments WHERE shipment_id = ?').get(parentShipmentId);
      if (!parent) {
        throw new Error(`Shipment ${parentShipmentId} not found.`);
      }
      if (parent.status === 'Delivered') {
        throw new Error('Cannot pool onto an already delivered shipment.');
      }
      const mode = seedConfig.TRANSPORT_MODES[parent.mode_id] || seedConfig.TRANSPORT_MODES.medium_truck;
      const usedRow = db
        .prepare('SELECT COALESCE(SUM(qty_reams), 0) AS used FROM shipment_items WHERE shipment_id = ?')
        .get(parentShipmentId);
      const freeReams = mode.capacityReams - Number(usedRow.used || 0);
      if (qty > freeReams) {
        throw new Error(`Only ${freeReams} reams free on ${parentShipmentId} (${mode.label}).`);
      }

      db.prepare('INSERT OR IGNORE INTO products (sku_id, product_type, name, weight_kg_per_ream) VALUES (?, ?, ?, ?)').run(
        prodDef.skuId,
        prodDef.productType,
        prodDef.name,
        prodDef.weightKgPerReam || 2.5
      );

      deductOriginStock(parent.origin_id, prodDef.skuId, qty);

      db.prepare(`
        INSERT INTO shipment_items (shipment_id, sku_id, qty_reams, sdg_override_flag)
        VALUES (?, ?, ?, ?)
      `).run(parentShipmentId, prodDef.skuId, qty, sdgOverrideFlag ? 1 : 0);

      db.prepare('UPDATE shipments SET is_pooled = 1, last_update = ? WHERE shipment_id = ?').run(
        seedConfig.formatTime(),
        parentShipmentId
      );

      const distKm = seedConfig.computeDistanceKm(parent.origin_id, parent.dest_id);
      const standaloneCo2 = seedConfig.computeCo2Kg(qty, distKm, parent.mode_id, prodDef.weightKgPerReam);
      const co2Saved = Number((standaloneCo2 * 0.45).toFixed(2));

      const metaCo2 = db.prepare("SELECT value FROM app_meta WHERE key = 'co2SavedKg'").get();
      const nextCo2 = Number((Number(metaCo2 ? metaCo2.value : 312) + co2Saved).toFixed(2));
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('co2SavedKg', ?)").run(String(nextCo2));

      appendTrackingHistory(parentShipmentId, {
        progress_pct: parent.progress_pct,
        lat: parent.lat,
        lng: parent.lng,
        speedKmh: parent.speed_kmh,
        city: parent.current_city,
        status: `Pooled +${qty} ${prodDef.name}`,
        time: seedConfig.formatTime()
      });

      appendAudit(
        parent.origin_id,
        parentShipmentId,
        'pool_join',
        `Pooled +${qty} ${prodDef.name} onto ${parentShipmentId} (${mode.label}), saving ${co2Saved} kg CO₂e.`,
        co2Saved
      );

      syncBranchInventoryFromShipments();
      return co2Saved;
    });

    loadIntoAppState(appState);
    const updated = appState.shipments.find((s) => s.id === parentShipmentId);
    return { shipment: updated, co2Saved: savedCo2 };
  }

  function updateStatusTx(appState, shipmentId, status, cityId) {
    runTransaction(() => {
      const s = db.prepare('SELECT * FROM shipments WHERE shipment_id = ?').get(shipmentId);
      if (!s) {
        const err = new Error(`Shipment ${shipmentId} not found.`);
        err.statusCode = 404;
        throw err;
      }
      if (s.status === 'Delivered') {
        throw new Error('Delivered orders cannot be updated again.');
      }

      const now = Date.now();
      const nowStr = seedConfig.formatTime(new Date(now));
      const mode = seedConfig.TRANSPORT_MODES[s.mode_id] || seedConfig.TRANSPORT_MODES.medium_truck;
      const cityBranch = cityId ? db.prepare('SELECT * FROM branches WHERE branch_id = ?').get(cityId) : null;

      let progressPct = s.progress_pct;
      let lat = s.lat;
      let lng = s.lng;
      let currentCity = s.current_city;
      if (cityBranch) {
        currentCity = cityBranch.name;
        lat = cityBranch.lat;
        lng = cityBranch.lng;
        if (cityId === s.origin_id) progressPct = 5;
        else if (cityId === s.dest_id) progressPct = status === 'Delivered' ? 100 : 92;
      }

      let eta = s.eta;
      let speedKmh = s.speed_kmh;
      let lastHeartbeat = now;
      let heartbeatLost = 0;

      let nextModeId = s.mode_id;
      let nextAltPath = s.alternate_path || null;
      if (status === 'Delivered') {
        progressPct = 100;
        eta = 'Arrived';
        speedKmh = 0;
        const destBranch = db.prepare('SELECT * FROM branches WHERE branch_id = ?').get(s.dest_id);
        lat = destBranch.lat;
        lng = destBranch.lng;
        currentCity = destBranch.name;

        const items = db
          .prepare('SELECT sku_id AS skuId, qty_reams AS qtyReams FROM shipment_items WHERE shipment_id = ?')
          .all(shipmentId);
        creditDestStock(s.dest_id, items);
        const deliveredQty = items.reduce((sum, it) => sum + Number(it.qtyReams || 0), 0);
        const metaUnits = db.prepare("SELECT value FROM app_meta WHERE key = 'unitsRebalanced'").get();
        db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('unitsRebalanced', ?)").run(
          String(Number(metaUnits ? metaUnits.value : 1450) + deliveredQty)
        );
        appendAudit(s.dest_id, shipmentId, 'delivery', `${shipmentId} delivered (+${deliveredQty} reams) to ${destBranch.name}.`, 0);
      } else if (status === 'Missing Anomaly') {
        eta = 'UNKNOWN (GPS Lost)';
        speedKmh = 0;
        heartbeatLost = 1;
        lastHeartbeat = s.last_heartbeat;
        appendAudit(s.dest_id, shipmentId, 'watchdog', `ALERT: ${shipmentId} marked Missing Anomaly.`, 0);
      } else if (status === 'Delayed') {
        eta = 'Delayed (+45m)';
        speedKmh = Math.round(mode.speedKmh * 0.55);
        appendAudit(s.dest_id, shipmentId, 'status_change', `${shipmentId} marked Delayed.`, 0);
      } else if (status === 'Rerouted') {
        const items = db
          .prepare('SELECT qty_reams FROM shipment_items WHERE shipment_id = ?')
          .all(shipmentId);
        const shipQty = Math.max(1, items.reduce((sum, it) => sum + Number(it.qty_reams || 0), 0));
        const routePlan = seedConfig.optimizeRoute(
          s.origin_id,
          s.dest_id,
          shipQty,
          appState,
          appState.policies || {},
          { modeId: s.mode_id }
        );
        if (routePlan) {
          nextModeId = routePlan.modeId;
          nextAltPath = JSON.stringify(routePlan.path);
          speedKmh = (seedConfig.TRANSPORT_MODES[nextModeId] || mode).speedKmh;
          eta = routePlan.etaMins >= 60 ? `${Math.floor(routePlan.etaMins / 60)}h ${routePlan.etaMins % 60}m (opt)` : `${routePlan.etaMins}m (opt)`;
          if (s.status !== 'Rerouted') {
            const co2Gain = Math.max(0, Number(routePlan.deltaCo2Kg || 0));
            const metaCo2 = db.prepare("SELECT value FROM app_meta WHERE key = 'co2SavedKg'").get();
            db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('co2SavedKg', ?)").run(
              String(Number((Number(metaCo2 ? metaCo2.value : 312) + co2Gain).toFixed(2)))
            );
            appendAudit(
              s.dest_id,
              shipmentId,
              'reroute',
              `${shipmentId} rerouted via ${routePlan.pathLabels.join(' → ')} (${routePlan.modeLabel}, ${co2Gain >= 0 ? '+' : ''}${co2Gain} kg CO₂ saved).`,
              co2Gain
            );
          }
        } else {
          eta = 'Rerouted (55m)';
          speedKmh = Math.round(mode.speedKmh * 1.1);
          if (s.status !== 'Rerouted') {
            appendAudit(s.dest_id, shipmentId, 'reroute', `${shipmentId} rerouted via alternate corridor.`, 0);
          }
        }
      } else if (status === 'Dispatched') {
        speedKmh = mode.speedKmh;
        eta = '1h 30m';
        appendAudit(s.origin_id, shipmentId, 'status_change', `${shipmentId} status set to Dispatched.`, 0);
      } else if (status === 'Out for Delivery') {
        progressPct = Math.max(progressPct, 85);
        speedKmh = Math.round(mode.speedKmh * 0.8);
        eta = '20m';
        appendAudit(s.dest_id, shipmentId, 'status_change', `${shipmentId} is Out for Delivery at ${currentCity}.`, 0);
      } else {
        speedKmh = mode.speedKmh;
        const remainingMins = Math.max(1, Math.round((1 - progressPct / 100) * 95));
        eta = `${remainingMins}m`;
        appendAudit(s.dest_id, shipmentId, 'status_change', `${shipmentId} updated to ${status}.`, 0);
      }

      db.prepare(`
        UPDATE shipments SET
          mode_id = ?, alternate_path = ?, status = ?, progress_pct = ?, eta = ?, current_city = ?, last_update = ?,
          lat = ?, lng = ?, speed_kmh = ?, silent_drop = 0, last_heartbeat = ?, heartbeat_lost = ?
        WHERE shipment_id = ?
      `).run(nextModeId, nextAltPath, status, progressPct, eta, currentCity, nowStr, lat, lng, speedKmh, lastHeartbeat, heartbeatLost, shipmentId);

      appendTrackingHistory(shipmentId, {
        progress_pct: progressPct,
        lat,
        lng,
        speedKmh,
        city: currentCity,
        status,
        time: nowStr
      });
      syncSuppliersFromShipments();
    });

    loadIntoAppState(appState);
    return appState.shipments.find((item) => item.id === shipmentId);
  }

  function applyActionTx(appState, shipmentId, action) {
    if (action === 'delay') return updateStatusTx(appState, shipmentId, 'Delayed', null);
    if (action === 'missing') return updateStatusTx(appState, shipmentId, 'Missing Anomaly', null);
    if (action === 'reroute') return updateStatusTx(appState, shipmentId, 'Rerouted', null);
    if (action === 'deliver') return updateStatusTx(appState, shipmentId, 'Delivered', null);

    runTransaction(() => {
      const s = db.prepare('SELECT * FROM shipments WHERE shipment_id = ?').get(shipmentId);
      if (!s) {
        const err = new Error(`Shipment ${shipmentId} not found.`);
        err.statusCode = 404;
        throw err;
      }
      if (s.status === 'Delivered') {
        throw new Error('Delivered orders cannot be updated again.');
      }
      const now = Date.now();
      const nowStr = seedConfig.formatTime(new Date(now));
      const mode = seedConfig.TRANSPORT_MODES[s.mode_id] || seedConfig.TRANSPORT_MODES.medium_truck;

      if (action === 'drop_heartbeat') {
        db.prepare(`
          UPDATE shipments SET silent_drop = 1, speed_kmh = 0, eta = 'Signal Weak (No Heartbeat)', last_update = ?
          WHERE shipment_id = ?
        `).run(nowStr, shipmentId);
        appendTrackingHistory(shipmentId, {
          progress_pct: s.progress_pct,
          lat: s.lat,
          lng: s.lng,
          speedKmh: 0,
          city: s.current_city,
          status: 'GPS Signal Dropped',
          time: nowStr
        });
        appendAudit(s.dest_id, shipmentId, 'watchdog', `${shipmentId} entered GPS dead-zone (12s watchdog active).`, 0);
      } else if (action === 'ping') {
        const nextStatus = s.status === 'Missing Anomaly' ? 'In Transit' : s.status;
        const remainingMins = Math.max(1, Math.round((1 - s.progress_pct / 100) * 95));
        const nextEta = s.status === 'Missing Anomaly' ? `${remainingMins}m (Signal Restored)` : s.eta;
        db.prepare(`
          UPDATE shipments SET status = ?, speed_kmh = ?, eta = ?, last_heartbeat = ?, heartbeat_lost = 0, silent_drop = 0, last_update = ?
          WHERE shipment_id = ?
        `).run(nextStatus, mode.speedKmh, nextEta, now, nowStr, shipmentId);
        appendTrackingHistory(shipmentId, {
          progress_pct: s.progress_pct,
          lat: s.lat,
          lng: s.lng,
          speedKmh: mode.speedKmh,
          city: s.current_city,
          status: 'GPS Ping OK',
          time: nowStr
        });
        appendAudit(s.dest_id, shipmentId, 'ping', `${shipmentId} GPS heartbeat restored (${s.lat}, ${s.lng}).`, 0);
      }
      syncSuppliersFromShipments();
    });

    loadIntoAppState(appState);
    return appState.shipments.find((item) => item.id === shipmentId);
  }

  function upsertRestockItem(appState, { branchId, productType, product, skuId, stockOnHand, deliveryDays, safetyDays }) {
    const resolvedSku = seedConfig.resolveSku(skuId || product, productType);
    const prodDef = seedConfig.PRODUCTS_BY_SKU[resolvedSku] || {
      skuId: resolvedSku,
      productType: productType || 'Paper & Office Supplies',
      name: product,
      weightKgPerReam: 2.5
    };
    runTransaction(() => {
      db.prepare('INSERT OR IGNORE INTO products (sku_id, product_type, name, weight_kg_per_ream) VALUES (?, ?, ?, ?)').run(
        prodDef.skuId,
        prodDef.productType,
        prodDef.name,
        prodDef.weightKgPerReam || 2.5
      );
      db.prepare(`
        INSERT INTO branch_inventory (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at)
        VALUES (?, ?, ?, 0, ?, ?, ?)
        ON CONFLICT(branch_id, sku_id) DO UPDATE SET
          stock_on_hand = excluded.stock_on_hand,
          lead_days = excluded.lead_days,
          safety_days = excluded.safety_days,
          updated_at = excluded.updated_at
      `).run(branchId, prodDef.skuId, stockOnHand, deliveryDays, safetyDays, Date.now());
      appendAudit(branchId, null, 'stock_update', `Updated stock count for ${prodDef.name} to ${stockOnHand} units.`, 0);
    });
    loadIntoAppState(appState);
  }

  function logRestockUsage(appState, restockId, qtyUsed, loggedDate) {
    const used = Number(qtyUsed);
    if (!Number.isFinite(used) || used <= 0) {
      throw new Error('Usage quantity must be a positive number.');
    }
    const [branchId, productName] = String(restockId || '').split('::');
    const resolvedSku = seedConfig.resolveSku(productName);
    const prodDef = seedConfig.PRODUCTS_BY_SKU[resolvedSku] || {
      skuId: resolvedSku,
      productType: 'Paper & Office Supplies',
      name: productName || 'A4 Standard Reams',
      weightKgPerReam: 2.5
    };

    const result = runTransaction(() => {
      const branchExists = db.prepare('SELECT 1 FROM branches WHERE branch_id = ?').get(branchId);
      if (!branchExists) return null;

      db.prepare('INSERT OR IGNORE INTO products (sku_id, product_type, name, weight_kg_per_ream) VALUES (?, ?, ?, ?)').run(
        prodDef.skuId,
        prodDef.productType,
        prodDef.name,
        prodDef.weightKgPerReam || 2.5
      );
      db.prepare(`
        INSERT OR IGNORE INTO branch_inventory
          (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at)
        VALUES (?, ?, 0, 0, 2, 2, ?)
      `).run(branchId, prodDef.skuId, Date.now());

      const inv = db
        .prepare('SELECT * FROM branch_inventory WHERE branch_id = ? AND sku_id = ?')
        .get(branchId, prodDef.skuId);
      if (!inv) return null;

      const dateStr = loggedDate || new Date().toISOString().slice(0, 10);
      db.prepare('INSERT INTO usage_logs (branch_id, sku_id, qty_used, logged_date, logged_at) VALUES (?, ?, ?, ?, ?)').run(
        branchId,
        prodDef.skuId,
        used,
        dateStr,
        Date.now()
      );

      const stats = db
        .prepare('SELECT SUM(qty_used) AS total, COUNT(DISTINCT logged_date) AS days FROM usage_logs WHERE branch_id = ? AND sku_id = ?')
        .get(branchId, prodDef.skuId);
      const avgDaily = stats && stats.days > 0 ? Number((stats.total / stats.days).toFixed(1)) : used;

      // Preserve stock_on_hand when logging usage
      db.prepare('UPDATE branch_inventory SET avg_daily_usage = ?, updated_at = ? WHERE branch_id = ? AND sku_id = ?').run(
        avgDaily,
        Date.now(),
        branchId,
        prodDef.skuId
      );
      appendAudit(branchId, null, 'usage_log', `Logged ${used} units usage for ${prodDef.name} (avg ${avgDaily}/day).`, 0);
      return { stockOnHand: Number(inv.stock_on_hand), avgDaily };
    });

    if (result) loadIntoAppState(appState);
    return result;
  }

  function persistSnapshotRows(appState) {
    const updateShip = db.prepare(`
      UPDATE shipments SET
        status = ?, progress_pct = ?, eta = ?, current_city = ?, last_update = ?,
        lat = ?, lng = ?, speed_kmh = ?, heading = ?, silent_drop = ?, last_heartbeat = ?, heartbeat_lost = ?
      WHERE shipment_id = ?
    `);
    for (const s of appState.shipments) {
      updateShip.run(
        s.status,
        Number(((s.progress || 0) * 100).toFixed(2)),
        s.eta,
        s.currentCity || '',
        s.lastUpdate,
        s.lat,
        s.lng,
        s.speedKmh || 0,
        s.heading || 'N 0°',
        s.silentDrop ? 1 : 0,
        s.lastHeartbeat || Date.now(),
        s.heartbeatLost ? 1 : 0,
        s.id
      );
    }

    if (appState.policies && appState.policies.autoSimulateUsage && Array.isArray(appState.restockItems)) {
      const updateStock = db.prepare('UPDATE branch_inventory SET stock_on_hand = ?, updated_at = ? WHERE branch_id = ? AND sku_id = ?');
      const now = Date.now();
      for (const r of appState.restockItems) {
        const skuId = r.skuId || seedConfig.resolveSku(r.product, r.productType);
        updateStock.run(Math.max(0, Math.round(Number(r.stockOnHand || 0))), now, r.branchId, skuId);
      }
    }

    const upsertMeta = db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)');
    upsertMeta.run('nextIdNum', String(appState.nextIdNum));
    upsertMeta.run('unitsRebalanced', String(appState.unitsRebalanced));
    upsertMeta.run('co2SavedKg', String(appState.co2SavedKg));
  }

  function saveAppState(appState) {
    runTransaction(() => persistSnapshotRows(appState));
  }

  function applySimulationEventsTx(appState, events) {
    runTransaction(() => {
      persistSnapshotRows(appState);
      for (const ev of events) {
        const s = appState.shipments.find((item) => item.id === ev.id);
        if (!s) continue;
        if (s.breadcrumbs && s.breadcrumbs[0]) {
          appendTrackingHistory(s.id, s.breadcrumbs[0]);
        }
        if (ev.type === 'delivered') {
          creditDestStock(s.dest, s.items || [{ skuId: s.skuId, qtyReams: s.qty }]);
          appendAudit(s.dest, s.id, 'delivery', `${s.id} arrived at ${appState.nodes[s.dest].name} (+${s.qty} reams).`, 0);
        } else if (ev.type === 'missing') {
          appendAudit(s.dest, s.id, 'watchdog', `WATCHDOG: ${s.id} missed GPS heartbeat (>12s) → Missing Anomaly.`, 0);
        } else if (ev.type === 'transit') {
          appendAudit(s.origin, s.id, 'status_change', `${s.id} departed ${appState.nodes[s.origin].name}.`, 0);
        }
      }
      syncSuppliersFromShipments();
    });
    loadIntoAppState(appState);
  }

  function updatePoliciesTx(appState, patch = {}) {
    const merged = seedConfig.normalizePolicies({
      ...(appState.policies || loadPoliciesYamlFile(seedConfig)),
      ...patch
    });
    runTransaction(() => {
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('policiesJson', ?)").run(JSON.stringify(merged));
      appendAudit(null, null, 'policy_update', `Updated policies: priority=${merged.priority}, maxBudget=₹${merged.maxBudgetPerTransfer}, carbonCap=${merged.carbonCapKg}kg.`, 0);
    });
    loadIntoAppState(appState);
    return appState.policies;
  }

  function applyOptimizedRouteTx(appState, shipmentId, options = {}) {
    let appliedRoute = null;
    runTransaction(() => {
      const s = db.prepare('SELECT * FROM shipments WHERE shipment_id = ?').get(shipmentId);
      if (!s) throw new Error(`Shipment ${shipmentId} not found.`);
      if (s.status === 'Delivered') throw new Error('Delivered orders cannot be rerouted.');
      const items = db.prepare('SELECT qty_reams FROM shipment_items WHERE shipment_id = ?').all(shipmentId);
      const shipQty = Math.max(1, items.reduce((sum, it) => sum + Number(it.qty_reams || 0), 0));

      const routePlan = options.routePlan || seedConfig.optimizeRoute(
        s.origin_id,
        s.dest_id,
        shipQty,
        appState,
        appState.policies || {},
        { modeId: s.mode_id }
      );
      if (!routePlan) throw new Error('No viable network path found.');
      appliedRoute = routePlan;

      const now = Date.now();
      const nowStr = seedConfig.formatTime(new Date(now));
      const mode = seedConfig.TRANSPORT_MODES[routePlan.modeId] || seedConfig.TRANSPORT_MODES.medium_truck;
      const etaLabel = routePlan.etaMins >= 60 ? `${Math.floor(routePlan.etaMins / 60)}h ${routePlan.etaMins % 60}m (opt)` : `${routePlan.etaMins}m (opt)`;
      const co2Gain = Math.max(0, Number(routePlan.deltaCo2Kg || 0));
      const progFrac = Math.max(0, Math.min(1, Number(s.progress_pct || 0) / 100));
      const nextGeo = seedConfig.computeGeoPosition(s.origin_id, s.dest_id, progFrac, routePlan.path);
      const nextHeading = seedConfig.computeHeading(s.origin_id, s.dest_id, progFrac, routePlan.path);

      db.prepare(`
        UPDATE shipments SET
          mode_id = ?, alternate_path = ?, status = 'Rerouted', eta = ?, speed_kmh = ?,
          lat = ?, lng = ?, heading = ?,
          silent_drop = 0, last_heartbeat = ?, heartbeat_lost = 0, last_update = ?
        WHERE shipment_id = ?
      `).run(routePlan.modeId, JSON.stringify(routePlan.path), etaLabel, mode.speedKmh, nextGeo.lat, nextGeo.lng, nextHeading, now, nowStr, shipmentId);

      if (s.status !== 'Rerouted' && co2Gain > 0) {
        const metaCo2 = db.prepare("SELECT value FROM app_meta WHERE key = 'co2SavedKg'").get();
        db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('co2SavedKg', ?)").run(
          String(Number((Number(metaCo2 ? metaCo2.value : 312) + co2Gain).toFixed(2)))
        );
      }
      appendTrackingHistory(shipmentId, {
        progress_pct: s.progress_pct,
        lat: s.lat,
        lng: s.lng,
        speedKmh: mode.speedKmh,
        city: s.current_city,
        status: `Route Applied (${routePlan.pathLabels.join('→')})`,
        time: nowStr
      });
      appendAudit(
        s.dest_id,
        shipmentId,
        'route_optimized',
        `Applied ${routePlan.pathLabels.join(' → ')} on ${shipmentId} via ${routePlan.modeLabel} (${co2Gain} kg CO₂ saved).`,
        co2Gain
      );
      syncSuppliersFromShipments();
    });
    loadIntoAppState(appState);
    return {
      shipment: appState.shipments.find((item) => item.id === shipmentId),
      routePlan: appliedRoute
    };
  }

  function evaluateInventoryAlertsTx(appState, now = Date.now()) {
    const policies = seedConfig.normalizePolicies(appState.policies || {});
    const alerts = seedConfig.computeInventoryAlerts(appState, policies);
    const newlyFired = [];
    const activeKeys = new Set(alerts.map((a) => a.alertKey));

    runTransaction(() => {
      const existingRows = db.prepare('SELECT * FROM alert_states').all();
      const byKey = new Map(existingRows.map((r) => [r.alert_key, r]));

      // Clear resolved alerts automatically
      for (const row of existingRows) {
        if (!activeKeys.has(row.alert_key) && row.status !== 'healthy') {
          db.prepare("UPDATE alert_states SET status = 'healthy', resolved_at = ? WHERE alert_key = ?").run(
            now,
            row.alert_key
          );
          appendAudit(
            row.branch_id,
            null,
            'alert_cleared',
            `Inventory alert cleared for ${row.sku_id} at ${row.branch_id}.`,
            0
          );
        }
      }

      // Deduplicate & respect cooldown before firing toast/audit
      const upsertAlert = db.prepare(`
        INSERT INTO alert_states (alert_key, branch_id, sku_id, status, last_fired_at, resolved_at)
        VALUES (?, ?, ?, 'critical', ?, NULL)
        ON CONFLICT(alert_key) DO UPDATE SET
          status = 'critical',
          last_fired_at = excluded.last_fired_at,
          resolved_at = NULL
      `);

      for (const a of alerts) {
        const prev = byKey.get(a.alertKey);
        const isFirstTime = !prev || prev.status !== 'critical';
        const cooldownExpired = prev && now - Number(prev.last_fired_at || 0) >= policies.alertCooldownMs;
        if (isFirstTime || cooldownExpired) {
          upsertAlert.run(a.alertKey, a.branchId, a.skuId, now);
          appendAudit(
            a.branchId,
            null,
            'inventory_alert',
            `Smart Warehouse alert: ${a.product} at ${a.branchName} (${a.daysUntilRunout ?? '0'}d left).`,
            0
          );
          newlyFired.push(a);
        }
      }
    });

    appState.inventoryAlerts = alerts;
    return newlyFired;
  }

  function resetDatabase(appState) {
    runTransaction(() => {
      db.exec(`
        DELETE FROM tracking_history;
        DELETE FROM audit_events;
        DELETE FROM usage_logs;
        DELETE FROM shipment_items;
        DELETE FROM shipments;
        DELETE FROM branch_inventory;
        DELETE FROM alert_states;
        DELETE FROM app_meta;
      `);
      seedReferenceData(db, seedConfig);
      seedFreshDatabase(db, seedConfig);
      ensureMetaDefaults();
      syncBranchInventoryFromShipments();
      syncSuppliersFromShipments();
    });
    loadIntoAppState(appState);
    appState.lastMemoDecision = null;
  }

  function seedBranchBaseInventory(database, cfg, ignoreExisting) {
    const baseAlloc = {
      central: [
        ['SKU-101', 1400, 30],
        ['SKU-102', 1000, 20],
        ['SKU-103', 900, 15],
        ['SKU-104', 900, 15]
      ],
      mysuru: [['SKU-101', 90, 60], ['SKU-102', 560, 15], ['SKU-103', 250, 10], ['SKU-104', 250, 10]],
      mangaluru: [['SKU-101', 280, 20], ['SKU-102', 200, 12], ['SKU-103', 200, 10]],
      hubballi: [['SKU-101', 460, 25], ['SKU-102', 600, 20], ['SKU-103', 40, 25], ['SKU-104', 320, 30]],
      kalaburagi: [['SKU-101', 140, 50], ['SKU-102', 110, 45], ['SKU-103', 120, 15], ['SKU-104', 120, 15]]
    };

    const sql = ignoreExisting
      ? `INSERT OR IGNORE INTO branch_inventory (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
      : `INSERT OR REPLACE INTO branch_inventory (branch_id, sku_id, stock_on_hand, avg_daily_usage, lead_days, safety_days, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`;
    const stmt = database.prepare(sql);
    const now = Date.now();
    for (const [bId, entries] of Object.entries(baseAlloc)) {
      for (const [skuId, stock, avg] of entries) {
        const prod = cfg.PRODUCTS_BY_SKU[skuId];
        const def = prod ? (cfg.INITIAL_RESTOCK_DEFAULTS || {})[`${bId}::${prod.name}`] : null;
        stmt.run(
          bId,
          skuId,
          def ? def.stockOnHand : stock,
          def ? def.avgDailyUsage : avg,
          def ? def.deliveryDays : 2,
          def ? def.safetyDays : 2,
          now
        );
      }
    }
  }

  function seedFreshDatabase(database, cfg) {
    seedBranchBaseInventory(database, cfg, false);

    const insertShip = database.prepare(`
      INSERT INTO shipments (
        shipment_id, origin_id, dest_id, mode_id, supplier_id, carrier, status, progress_pct,
        departure_time, eta, expected_delivery, current_city, last_update,
        lat, lng, speed_kmh, heading, silent_drop, last_heartbeat, heartbeat_lost,
        is_pooled, parent_pool_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = database.prepare(`
      INSERT INTO shipment_items (shipment_id, sku_id, qty_reams, sdg_override_flag)
      VALUES (?, ?, ?, 0)
    `);
    const insertHist = database.prepare(`
      INSERT INTO tracking_history (shipment_id, progress_pct, lat, lng, speed_kmh, city, status, time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = Date.now();
    cfg.INITIAL_SHIPMENTS.forEach((s, idx) => {
      insertShip.run(
        s.id,
        s.origin,
        s.dest,
        s.modeId || 'medium_truck',
        cfg.resolveSupplierId(s.carrier),
        s.carrier,
        s.status,
        Number(((s.progress || 0) * 100).toFixed(2)),
        s.departureTime || s.lastUpdate,
        s.eta,
        s.expectedDelivery,
        s.currentCity,
        s.lastUpdate,
        s.lat,
        s.lng,
        s.speedKmh || 0,
        s.heading,
        s.silentDrop ? 1 : 0,
        s.lastHeartbeat,
        s.heartbeatLost ? 1 : 0,
        s.isPooled ? 1 : 0,
        s.parentPoolId || null,
        now - idx * 1000
      );
      insertItem.run(s.id, s.skuId || cfg.resolveSku(s.product, s.productType), s.qty);
      for (const b of s.breadcrumbs || []) {
        insertHist.run(
          s.id,
          Number(((b.progress || 0) * 100).toFixed(2)),
          b.lat,
          b.lng,
          b.speedKmh || 0,
          b.city || s.currentCity,
          b.status,
          b.time
        );
      }
    });

    // Seed sample usage history + audit events for Branch Dashboards
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(now - 86400000).toISOString().slice(0, 10);
    const insertUsage = database.prepare(`
      INSERT INTO usage_logs (branch_id, sku_id, qty_used, logged_date, logged_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertUsage.run('mysuru', 'SKU-101', 60, today, now - 3600000);
    insertUsage.run('mysuru', 'SKU-101', 60, yesterday, now - 86400000);
    insertUsage.run('kalaburagi', 'SKU-102', 45, today, now - 7200000);
    insertUsage.run('hubballi', 'SKU-103', 25, today, now - 5400000);

    database.prepare(`
      INSERT INTO audit_events (branch_id, shipment_id, event_type, message, co2_delta_kg, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('central', 'DM-101', 'dispatch', 'Dispatched DM-101 (500 A4 Standard Reams) via Medium Rigid Truck to Mysuru.', 0, now - 300000);
    database.prepare(`
      INSERT INTO audit_events (branch_id, shipment_id, event_type, message, co2_delta_kg, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('kalaburagi', 'DM-105', 'reroute', 'Rerouted DM-105 onto Rail Freight corridor (+18 kg CO₂ saved).', 18, now - 180000);
  }

  return {
    db,
    computeRestockMetrics,
    loadIntoAppState,
    saveAppState,
    createOrderTx,
    poolOrderTx,
    updateStatusTx,
    applyActionTx,
    applySimulationEventsTx,
    upsertRestockItem,
    logRestockUsage,
    appendTrackingHistory,
    appendAudit,
    syncBranchInventoryFromShipments,
    updatePoliciesTx,
    applyOptimizedRouteTx,
    evaluateInventoryAlertsTx,
    resetDatabase
  };
}

module.exports = { initDatabase, computeRestockMetrics };
