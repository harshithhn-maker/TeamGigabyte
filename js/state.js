// ============================================================
// Application State, Telemetry Helpers, Restock & Mutation Methods
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  function cloneNodes(nodes) {
    const copy = {};
    Object.keys(nodes).forEach((key) => {
      copy[key] = { ...nodes[key] };
    });
    return copy;
  }

  function cloneShipments(list) {
    return list.map((s) => ({
      ...s,
      breadcrumbs: Array.isArray(s.breadcrumbs) ? s.breadcrumbs.map((b) => ({ ...b })) : []
    }));
  }

  function cloneRestock(list) {
    return (list || []).map((r) => ({ ...r }));
  }

  function buildInitialRestock(shipments) {
    const seen = new Set();
    const items = [];
    for (const s of shipments) {
      const id = `${s.dest}::${s.product}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const def = (DM.INITIAL_RESTOCK_DEFAULTS || {})[id] || {
        stockOnHand: 35,
        deliveryDays: 2,
        safetyDays: 2,
        avgDailyUsage: 10
      };
      items.push({
        id,
        branchId: s.dest,
        productType: s.productType,
        product: s.product,
        stockOnHand: def.stockOnHand,
        deliveryDays: def.deliveryDays,
        safetyDays: def.safetyDays,
        avgDailyUsage: def.avgDailyUsage
      });
    }
    return items;
  }

  function enrichRestockItem(item, shipments) {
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
      runOutDate = new Date(Date.now() + daysUntilRunout * 86400000).toISOString().slice(0, 10);
    }

    const targetStock = Math.ceil(avgDaily * (deliveryDays + safetyDays));
    const suggestedOrderQty = avgDaily > 0 ? Math.max(0, targetStock - (stockOnHand + incomingQty)) : 0;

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

  function pushBreadcrumb(shipment, statusOverride, cityOverride) {
    if (!Array.isArray(shipment.breadcrumbs)) {
      shipment.breadcrumbs = [];
    }
    shipment.breadcrumbs.unshift({
      progress: shipment.progress,
      lat: shipment.lat,
      lng: shipment.lng,
      speedKmh: shipment.speedKmh,
      city: cityOverride || shipment.currentCity || '',
      status: statusOverride || shipment.status,
      time: DM.formatTime()
    });
    if (shipment.breadcrumbs.length > 18) {
      shipment.breadcrumbs.length = 18;
    }
  }

  const initialShipments = cloneShipments(DM.INITIAL_SHIPMENTS);

  DM.AppState = {
    nodes: cloneNodes(DM.NETWORK_NODES),
    edges: DM.NETWORK_EDGES.map((edge) => [...edge]),
    shipments: initialShipments,
    restockItems: buildInitialRestock(initialShipments).map((r) => enrichRestockItem(r, initialShipments)),
    filter: 'All',
    logs: [],
    nextIdNum: 107,
    isSimRunning: true,
    unitsRebalanced: 1450,
    co2SavedKg: 312,
    selectedShipmentId: null,
    transportMode: 'local', // 'sse' | 'local'
    lastRefreshed: DM.formatTime(),

    recomputeRestock() {
      // Ensure every shipment destination+product exists in restockItems
      const existingIds = new Set(this.restockItems.map((r) => r.id));
      for (const s of this.shipments) {
        const id = `${s.dest}::${s.product}`;
        if (!existingIds.has(id)) {
          existingIds.add(id);
          this.restockItems.push({
            id,
            branchId: s.dest,
            productType: s.productType,
            product: s.product,
            stockOnHand: 35,
            deliveryDays: 2,
            safetyDays: 2,
            avgDailyUsage: 10
          });
        }
      }
      this.restockItems = this.restockItems.map((r) => enrichRestockItem(r, this.shipments));
    },

    reset() {
      this.nodes = cloneNodes(DM.NETWORK_NODES);
      this.edges = DM.NETWORK_EDGES.map((edge) => [...edge]);
      this.shipments = cloneShipments(DM.INITIAL_SHIPMENTS);
      this.restockItems = buildInitialRestock(this.shipments).map((r) => enrichRestockItem(r, this.shipments));
      this.filter = 'All';
      this.logs = [];
      this.nextIdNum = 107;
      this.isSimRunning = true;
      this.unitsRebalanced = 1450;
      this.co2SavedKg = 312;
      this.selectedShipmentId = null;
      this.lastRefreshed = DM.formatTime();
      return this.getSnapshot();
    },

    addLog(message, type = 'info') {
      const entry = {
        message,
        type,
        timestamp: DM.formatTime()
      };
      this.logs.unshift(entry);
      if (this.logs.length > 40) {
        this.logs.length = 40;
      }
      return entry;
    },

    clearLogs() {
      this.logs = [];
    },

    getSnapshot() {
      this.recomputeRestock();
      return {
        nodes: cloneNodes(this.nodes),
        edges: this.edges.map((e) => [...e]),
        shipments: cloneShipments(this.shipments),
        restockItems: cloneRestock(this.restockItems),
        logs: this.logs.map((l) => ({ ...l })),
        nextIdNum: this.nextIdNum,
        isSimRunning: this.isSimRunning,
        unitsRebalanced: this.unitsRebalanced,
        co2SavedKg: this.co2SavedKg,
        lastRefreshed: DM.formatTime(),
        serverTime: Date.now()
      };
    },

    applySnapshot(snapshot) {
      if (!snapshot) return;
      if (snapshot.nodes) this.nodes = cloneNodes(snapshot.nodes);
      if (snapshot.edges) this.edges = snapshot.edges.map((e) => [...e]);
      if (snapshot.shipments) this.shipments = cloneShipments(snapshot.shipments);
      if (Array.isArray(snapshot.restockItems)) this.restockItems = cloneRestock(snapshot.restockItems);
      if (Array.isArray(snapshot.logs)) this.logs = snapshot.logs.map((l) => ({ ...l }));
      if (typeof snapshot.nextIdNum === 'number') this.nextIdNum = snapshot.nextIdNum;
      if (typeof snapshot.isSimRunning === 'boolean') this.isSimRunning = snapshot.isSimRunning;
      if (typeof snapshot.unitsRebalanced === 'number') this.unitsRebalanced = snapshot.unitsRebalanced;
      if (typeof snapshot.co2SavedKg === 'number') this.co2SavedKg = snapshot.co2SavedKg;
      this.lastRefreshed = snapshot.lastRefreshed || DM.formatTime();
    },

    addShipment({ origin, dest, qty, productType, product, paperType, carrier, expectedDelivery }) {
      const originNode = this.nodes[origin];
      if (!originNode || !this.nodes[dest] || origin === dest) {
        throw new Error('Origin and destination branches must both be chosen and different.');
      }
      if (qty > originNode.stock) {
        throw new Error(
          `Insufficient stock at ${originNode.name}: requested ${qty}, available ${originNode.stock}.`
        );
      }
      const todayStr = new Date().toISOString().slice(0, 10);
      const targetDate = expectedDelivery || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      if (targetDate < todayStr) {
        throw new Error('Expected delivery date must be today or later.');
      }

      const resolvedType = productType || 'Paper & Office Supplies';
      const resolvedProduct = product || paperType || 'A4 Standard Reams';
      const newId = `DM-${this.nextIdNum++}`;
      originNode.stock = originNode.stock - qty;

      const geo = DM.computeGeoPosition(origin, dest, 0.04);
      const nowStr = DM.formatTime();
      const shipment = {
        id: newId,
        productType: resolvedType,
        product: resolvedProduct,
        cargo: `${qty} ${resolvedProduct}`,
        qty,
        origin,
        dest,
        carrier,
        status: 'Dispatched',
        progress: 0.04,
        eta: '1h 35m',
        expectedDelivery: targetDate,
        currentCity: originNode.name,
        lastUpdate: nowStr,
        lat: geo.lat,
        lng: geo.lng,
        speedKmh: 0,
        heading: DM.computeHeading(origin, dest),
        silentDrop: false,
        lastHeartbeat: Date.now(),
        heartbeatLost: false,
        breadcrumbs: [
          {
            progress: 0.04,
            lat: geo.lat,
            lng: geo.lng,
            speedKmh: 0,
            city: originNode.name,
            status: 'Dispatched',
            time: nowStr
          }
        ]
      };

      this.shipments.unshift(shipment);
      this.recomputeRestock();
      return shipment;
    },

    setManualStatus(id, status, cityId) {
      const s = this.shipments.find((item) => item.id === id);
      if (!s) return null;
      if (s.status === 'Delivered') {
        throw new Error('Delivered orders cannot be updated again.');
      }

      const now = Date.now();
      s.lastUpdate = DM.formatTime();
      s.silentDrop = false;

      const cityNode = cityId ? this.nodes[cityId] : null;
      if (cityNode) {
        s.currentCity = cityNode.name;
        s.lat = cityNode.lat;
        s.lng = cityNode.lng;
        if (cityId === s.origin) s.progress = 0.05;
        else if (cityId === s.dest) s.progress = status === 'Delivered' ? 1.0 : 0.92;
      }

      if (status === 'Delivered') {
        s.status = 'Delivered';
        s.progress = 1.0;
        s.eta = 'Arrived';
        s.speedKmh = 0;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        const destGeo = DM.computeGeoPosition(s.origin, s.dest, 1.0);
        s.lat = destGeo.lat;
        s.lng = destGeo.lng;
        s.currentCity = this.nodes[s.dest].name;
        this.nodes[s.dest].stock = Math.min(
          this.nodes[s.dest].capacity,
          this.nodes[s.dest].stock + s.qty
        );
        this.unitsRebalanced += s.qty;
      } else if (status === 'Missing Anomaly') {
        s.status = 'Missing Anomaly';
        s.eta = 'UNKNOWN (GPS Lost)';
        s.speedKmh = 0;
        s.heartbeatLost = true;
      } else if (status === 'Delayed') {
        s.status = 'Delayed';
        s.eta = 'Delayed (+45m)';
        s.speedKmh = 36;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
      } else if (status === 'Rerouted') {
        if (s.status !== 'Rerouted') this.co2SavedKg += 18;
        s.status = 'Rerouted';
        s.eta = 'Rerouted (55m)';
        s.speedKmh = 84;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
      } else if (status === 'Dispatched') {
        s.status = 'Dispatched';
        s.speedKmh = 45;
        s.eta = '1h 30m';
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
      } else if (status === 'Out for Delivery') {
        s.status = 'Out for Delivery';
        s.progress = Math.max(s.progress, 0.85);
        s.speedKmh = 52;
        s.eta = '20m';
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
      } else {
        s.status = 'In Transit';
        s.speedKmh = 78;
        const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
        s.eta = `${remainingMins}m`;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
      }

      pushBreadcrumb(s, s.status, s.currentCity);
      this.recomputeRestock();
      return s;
    },

    updateStatus(id, action) {
      const s = this.shipments.find((item) => item.id === id);
      if (!s) return null;
      if (s.status === 'Delivered') {
        throw new Error('Delivered orders cannot be updated again.');
      }

      const now = Date.now();
      s.lastUpdate = DM.formatTime();

      if (action === 'delay') {
        s.status = 'Delayed';
        s.eta = 'Delayed (+45m)';
        s.speedKmh = 36;
        s.silentDrop = false;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        pushBreadcrumb(s, 'Delayed');
      } else if (action === 'missing') {
        s.status = 'Missing Anomaly';
        s.eta = 'UNKNOWN (GPS Lost)';
        s.speedKmh = 0;
        s.silentDrop = false;
        s.heartbeatLost = true;
        pushBreadcrumb(s, 'Missing Anomaly');
      } else if (action === 'drop_heartbeat') {
        s.silentDrop = true;
        s.speedKmh = 0;
        s.eta = 'Signal Weak (No Heartbeat)';
        pushBreadcrumb(s, 'GPS Signal Dropped');
      } else if (action === 'reroute') {
        s.status = 'Rerouted';
        s.eta = 'Rerouted (55m)';
        s.speedKmh = 84;
        s.silentDrop = false;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        this.co2SavedKg += 18;
        pushBreadcrumb(s, 'Rerouted');
      } else if (action === 'ping') {
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        s.silentDrop = false;
        if (s.status === 'Missing Anomaly') {
          s.status = 'In Transit';
          s.speedKmh = 78;
          const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
          s.eta = `${remainingMins}m (Signal Restored)`;
        }
        pushBreadcrumb(s, 'GPS Ping OK');
      } else if (action === 'deliver') {
        s.status = 'Delivered';
        s.progress = 1.0;
        s.eta = 'Arrived';
        s.speedKmh = 0;
        s.silentDrop = false;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        const geo = DM.computeGeoPosition(s.origin, s.dest, 1.0);
        s.lat = geo.lat;
        s.lng = geo.lng;
        s.currentCity = this.nodes[s.dest].name;
        this.nodes[s.dest].stock = Math.min(
          this.nodes[s.dest].capacity,
          this.nodes[s.dest].stock + s.qty
        );
        this.unitsRebalanced += s.qty;
        pushBreadcrumb(s, 'Delivered', s.currentCity);
      }

      this.recomputeRestock();
      return s;
    },

    upsertRestockItem({ branchId, productType, product, stockOnHand, deliveryDays, safetyDays }) {
      const id = `${branchId}::${product}`;
      const idx = this.restockItems.findIndex((r) => r.id === id);
      const existing = idx >= 0 ? this.restockItems[idx] : null;
      const base = {
        id,
        branchId,
        productType: productType || (existing ? existing.productType : 'Paper & Office Supplies'),
        product,
        stockOnHand: Math.max(0, Number(stockOnHand || 0)),
        deliveryDays: Math.max(1, Number(deliveryDays || 2)),
        safetyDays: Math.max(0, Number(safetyDays || 2)),
        avgDailyUsage: existing ? existing.avgDailyUsage : 0
      };
      if (idx >= 0) this.restockItems[idx] = base;
      else this.restockItems.push(base);
      this.recomputeRestock();
      return this.restockItems.find((r) => r.id === id);
    },

    logRestockUsage(restockId, qtyUsed) {
      const idx = this.restockItems.findIndex((r) => r.id === restockId);
      if (idx < 0) return null;
      const item = this.restockItems[idx];
      const used = Number(qtyUsed);
      if (!Number.isFinite(used) || used <= 0) {
        throw new Error('Usage quantity must be a positive number.');
      }
      item.avgDailyUsage = item.avgDailyUsage > 0 ? Number(((item.avgDailyUsage + used) / 2).toFixed(1)) : used;
      this.recomputeRestock();
      return this.restockItems[idx];
    },

    stepSimulation(now = Date.now()) {
      const events = [];
      const timeoutMs = DM.HEARTBEAT_TIMEOUT_MS || 12000;

      // 1. Check heartbeat timeouts on active shipments
      this.shipments.forEach((s) => {
        if (s.status === 'Delivered' || s.status === 'Missing Anomaly') return;
        if (s.heartbeatLost || now - s.lastHeartbeat > timeoutMs) {
          s.status = 'Missing Anomaly';
          s.eta = 'UNKNOWN (Heartbeat Timeout)';
          s.speedKmh = 0;
          s.heartbeatLost = true;
          s.silentDrop = false;
          s.lastUpdate = DM.formatTime(new Date(now));
          pushBreadcrumb(s, 'Heartbeat Timeout');
          events.push({
            type: 'missing',
            id: s.id,
            message: `WATCHDOG: <strong>${s.id}</strong> missed GPS heartbeat (>12s) → flagged <b>Missing Anomaly</b>.`
          });
        }
      });

      // 2. Advance active shipments that still have live telemetry
      const active = this.shipments.filter(
        (s) => s.status !== 'Delivered' && s.status !== 'Missing Anomaly' && !s.silentDrop
      );

      active.forEach((s) => {
        const step =
          s.status === 'Delayed' ? 0.008 : s.status === 'Rerouted' ? 0.022 : 0.015;

        if (s.status === 'Scheduled' || s.status === 'Dispatched') {
          s.status = 'In Transit';
          s.speedKmh = 78;
          s.eta = '1h 30m';
          s.currentCity = `Departed ${this.nodes[s.origin].name}`;
          s.lastHeartbeat = now;
          s.lastUpdate = DM.formatTime(new Date(now));
          pushBreadcrumb(s, 'In Transit');
          events.push({
            type: 'transit',
            id: s.id,
            message: `<strong>${s.id}</strong> departed ${this.nodes[s.origin].name} → <b>In Transit</b>.`
          });
        } else {
          s.progress = Math.min(1.0, s.progress + step);
          const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress);
          s.lat = geo.lat;
          s.lng = geo.lng;
          s.heading = DM.computeHeading(s.origin, s.dest);
          s.lastHeartbeat = now;
          s.lastUpdate = DM.formatTime(new Date(now));

          const originName = this.nodes[s.origin].name;
          const destName = this.nodes[s.dest].name;
          if (s.progress < 0.2) s.currentCity = `Near ${originName}`;
          else if (s.progress > 0.85) {
            s.currentCity = `Out for Delivery (${destName})`;
            if (s.status === 'In Transit') s.status = 'Out for Delivery';
          } else {
            s.currentCity = `Corridor (${originName} → ${destName})`;
          }

          const baseSpeed = s.status === 'Delayed' ? 36 : s.status === 'Rerouted' ? 84 : 78;
          const jitter = Math.round((Math.random() - 0.5) * 8);
          s.speedKmh = Math.max(15, baseSpeed + jitter);

          const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
          if (s.progress >= 1.0) {
            s.status = 'Delivered';
            s.eta = 'Arrived';
            s.speedKmh = 0;
            s.currentCity = destName;
            this.nodes[s.dest].stock = Math.min(
              this.nodes[s.dest].capacity,
              this.nodes[s.dest].stock + s.qty
            );
            this.unitsRebalanced += s.qty;
            pushBreadcrumb(s, 'Delivered', destName);
            events.push({
              type: 'delivered',
              id: s.id,
              message: `<strong>${s.id}</strong> arrived at ${destName} (<b>Delivered</b>).`
            });
          } else {
            s.eta =
              s.status === 'Delayed'
                ? `${remainingMins + 30}m (delayed)`
                : `${remainingMins}m`;

            const lastCrumb = s.breadcrumbs[0];
            if (!lastCrumb || Math.abs(s.progress - lastCrumb.progress) >= 0.06) {
              pushBreadcrumb(s);
            }
          }
        }
      });

      this.lastRefreshed = DM.formatTime(new Date(now));
      this.recomputeRestock();
      return events;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
