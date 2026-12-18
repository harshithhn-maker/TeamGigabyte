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
      items: Array.isArray(s.items) ? s.items.map((it) => ({ ...it })) : [],
      breadcrumbs: Array.isArray(s.breadcrumbs) ? s.breadcrumbs.map((b) => ({ ...b })) : []
    }));
  }

  function cloneRestock(list) {
    return (list || []).map((r) => ({ ...r }));
  }

  function cloneList(list) {
    return (list || []).map((item) => ({ ...item }));
  }

  function cloneModes(modes) {
    const source = modes || DM.TRANSPORT_MODES || {};
    const copy = {};
    Object.keys(source).forEach((k) => {
      copy[k] = { ...source[k] };
    });
    return copy;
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
        (
          (Array.isArray(s.items) && s.items.some((it) => (it.product || '').toLowerCase() === item.product.toLowerCase())) ||
          (s.product || '').toLowerCase() === item.product.toLowerCase()
        )
    );
    const incomingQty = incomingShipments.reduce((sum, s) => {
      if (Array.isArray(s.items) && s.items.length > 0) {
        const matching = s.items
          .filter((it) => (it.product || '').toLowerCase() === item.product.toLowerCase())
          .reduce((acc, it) => acc + (it.qtyReams || 0), 0);
        return sum + matching;
      }
      return sum + (s.qty || 0);
    }, 0);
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
      incomingQty,
      daysUntilRunout,
      runOutDate,
      suggestedOrderQty,
      recommendation,
      speedUpShipmentId,
      speedUpShipmentEta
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
    transportModes: cloneModes(DM.TRANSPORT_MODES),
    shipments: initialShipments,
    suppliers: typeof DM.computeSupplierScorecard === 'function' ? DM.computeSupplierScorecard(initialShipments) : [],
    restockItems: buildInitialRestock(initialShipments).map((r) => enrichRestockItem(r, initialShipments)),
    policies: typeof DM.normalizePolicies === 'function' ? DM.normalizePolicies(DM.DEFAULT_POLICIES || {}) : { priority: 'carbon', autoSimulateUsage: false, autoFlagHeartbeat: true, preferPooling: true, criticalVendorGuardrail: true, maxBudgetPerTransfer: 15000, carbonCapKg: 120 },
    inventoryAlerts: [],
    lastMemoDecision: null,
    usageLogs: [],
    auditEvents: [],
    filter: 'All',
    logs: [],
    nextIdNum: 107,
    isSimRunning: true,
    unitsRebalanced: 1450,
    co2SavedKg: 312,
    selectedShipmentId: null,
    selectedBranchId: null,
    transportMode: 'local', // 'sse' | 'local'
    lastRefreshed: DM.formatTime(),

    recomputeRestock() {
      // Ensure every shipment destination+product exists in restockItems
      const existingIds = new Set(this.restockItems.map((r) => r.id));
      for (const s of this.shipments) {
        const list = Array.isArray(s.items) && s.items.length > 0
          ? s.items.map((it) => ({ productType: it.productType || s.productType, product: it.product || s.product }))
          : [{ productType: s.productType, product: s.product }];
        for (const entry of list) {
          const id = `${s.dest}::${entry.product}`;
          if (!existingIds.has(id)) {
            existingIds.add(id);
            this.restockItems.push({
              id,
              branchId: s.dest,
              skuId: DM.resolveSku ? DM.resolveSku(entry.product, entry.productType) : null,
              productType: entry.productType,
              product: entry.product,
              stockOnHand: 35,
              deliveryDays: 2,
              safetyDays: 2,
              avgDailyUsage: 10
            });
          }
        }
      }
      this.restockItems = this.restockItems.map((r) => enrichRestockItem(r, this.shipments));
    },

    recomputeSuppliers() {
      if (typeof DM.computeSupplierScorecard === 'function') {
        this.suppliers = DM.computeSupplierScorecard(this.shipments);
      }
    },

    recomputeAlerts() {
      if (typeof DM.computeInventoryAlerts === 'function') {
        this.inventoryAlerts = DM.computeInventoryAlerts(this, this.policies);
      }
    },

    updatePolicies(patch = {}) {
      this.policies = typeof DM.normalizePolicies === 'function'
        ? DM.normalizePolicies({ ...this.policies, ...patch })
        : { ...this.policies, ...patch };
      this.recomputeAlerts();
      return this.policies;
    },

    applyOptimizedRoute(shipmentId, opts = {}) {
      const s = this.shipments.find((item) => item.id === shipmentId);
      if (!s) throw new Error(`Shipment ${shipmentId} not found.`);
      if (s.status === 'Delivered') throw new Error('Delivered orders cannot be rerouted.');
      const routePlan = opts.routePlan || (typeof DM.optimizeRoute === 'function'
        ? DM.optimizeRoute(s.origin, s.dest, s.qty, this, this.policies, s)
        : null);
      if (!routePlan) throw new Error('No viable network route found.');
      const now = Date.now();
      const co2Gain = Math.max(0, Number(routePlan.deltaCo2Kg || 0));
      if (s.status !== 'Rerouted' && co2Gain > 0) {
        this.co2SavedKg = Number((this.co2SavedKg + co2Gain).toFixed(2));
      }
      s.modeId = routePlan.modeId;
      s.modeLabel = routePlan.modeLabel;
      s.alternatePath = routePlan.path;
      const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress, s.alternatePath);
      s.lat = geo.lat;
      s.lng = geo.lng;
      s.heading = DM.computeHeading(s.origin, s.dest, s.progress, s.alternatePath);
      s.status = 'Rerouted';
      s.eta = routePlan.etaMins >= 60 ? `${Math.floor(routePlan.etaMins / 60)}h ${routePlan.etaMins % 60}m (opt)` : `${routePlan.etaMins}m (opt)`;
      s.speedKmh = (DM.TRANSPORT_MODES[routePlan.modeId] || DM.TRANSPORT_MODES.medium_truck).speedKmh;
      s.silentDrop = false;
      s.lastHeartbeat = now;
      s.heartbeatLost = false;
      s.lastUpdate = DM.formatTime(new Date(now));
      pushBreadcrumb(s, `Route Applied (${routePlan.pathLabels.join('→')})`);
      this.addAuditEvent(
        'route_optimized',
        `Applied ${routePlan.pathLabels.join(' → ')} on ${s.id} via ${routePlan.modeLabel} (+${co2Gain} kg CO₂ saved).`,
        { branchId: s.dest, shipmentId: s.id, co2DeltaKg: co2Gain }
      );
      this.recomputeRestock();
      this.recomputeSuppliers();
      this.recomputeAlerts();
      return { shipment: s, routePlan };
    },

    reset() {
      this.nodes = cloneNodes(DM.NETWORK_NODES);
      this.edges = DM.NETWORK_EDGES.map((edge) => [...edge]);
      this.transportModes = cloneModes(DM.TRANSPORT_MODES);
      this.shipments = cloneShipments(DM.INITIAL_SHIPMENTS);
      this.policies = typeof DM.normalizePolicies === 'function' ? DM.normalizePolicies(DM.DEFAULT_POLICIES || {}) : this.policies;
      this.lastMemoDecision = null;
      this.recomputeSuppliers();
      this.restockItems = buildInitialRestock(this.shipments).map((r) => enrichRestockItem(r, this.shipments));
      this.recomputeAlerts();
      this.usageLogs = [];
      this.auditEvents = [];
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

    addAuditEvent(eventType, message, { branchId = null, shipmentId = null, co2DeltaKg = 0 } = {}) {
      const evt = {
        eventId: Date.now() + Math.floor(Math.random() * 1000),
        branchId,
        shipmentId,
        eventType,
        message,
        co2DeltaKg: Number(co2DeltaKg || 0),
        createdAt: new Date().toISOString(),
        time: DM.formatTime()
      };
      this.auditEvents.unshift(evt);
      if (this.auditEvents.length > 60) this.auditEvents.length = 60;
      return evt;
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
      if (!Array.isArray(this.suppliers) || this.suppliers.length === 0) {
        this.recomputeSuppliers();
      }
      this.recomputeAlerts();
      return {
        nodes: cloneNodes(this.nodes),
        edges: this.edges.map((e) => [...e]),
        transportModes: cloneModes(this.transportModes),
        shipments: cloneShipments(this.shipments),
        suppliers: cloneList(this.suppliers),
        restockItems: cloneRestock(this.restockItems),
        policies: { ...this.policies },
        inventoryAlerts: cloneList(this.inventoryAlerts),
        lastMemoDecision: this.lastMemoDecision ? { ...this.lastMemoDecision } : null,
        usageLogs: cloneList(this.usageLogs),
        auditEvents: cloneList(this.auditEvents),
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
      if (snapshot.transportModes) this.transportModes = cloneModes(snapshot.transportModes);
      if (snapshot.shipments) this.shipments = cloneShipments(snapshot.shipments);
      if (Array.isArray(snapshot.suppliers)) this.suppliers = cloneList(snapshot.suppliers);
      else this.recomputeSuppliers();
      if (snapshot.policies) this.policies = typeof DM.normalizePolicies === 'function' ? DM.normalizePolicies(snapshot.policies) : snapshot.policies;
      if (Array.isArray(snapshot.restockItems)) this.restockItems = cloneRestock(snapshot.restockItems);
      if (Array.isArray(snapshot.inventoryAlerts)) this.inventoryAlerts = cloneList(snapshot.inventoryAlerts);
      else this.recomputeAlerts();
      if ('lastMemoDecision' in snapshot) this.lastMemoDecision = snapshot.lastMemoDecision;
      if (Array.isArray(snapshot.usageLogs)) this.usageLogs = cloneList(snapshot.usageLogs);
      if (Array.isArray(snapshot.auditEvents)) this.auditEvents = cloneList(snapshot.auditEvents);
      if (Array.isArray(snapshot.logs)) this.logs = snapshot.logs.map((l) => ({ ...l }));
      if (typeof snapshot.nextIdNum === 'number') this.nextIdNum = snapshot.nextIdNum;
      if (typeof snapshot.isSimRunning === 'boolean') this.isSimRunning = snapshot.isSimRunning;
      if (typeof snapshot.unitsRebalanced === 'number') this.unitsRebalanced = snapshot.unitsRebalanced;
      if (typeof snapshot.co2SavedKg === 'number') this.co2SavedKg = snapshot.co2SavedKg;
      this.lastRefreshed = snapshot.lastRefreshed || DM.formatTime();
    },

    addShipment({ origin, dest, qty, productType, product, paperType, skuId, modeId, carrier, expectedDelivery, sdgOverrideFlag }) {
      const originNode = this.nodes[origin];
      if (!originNode || !this.nodes[dest] || origin === dest) {
        throw new Error('Origin and destination branches must both be chosen and different.');
      }
      const parsedQty = Number(qty);
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        throw new Error('Quantity must be a positive number.');
      }
      if (parsedQty > originNode.stock) {
        throw new Error(
          `Insufficient stock at ${originNode.name}: requested ${parsedQty}, available ${originNode.stock}.`
        );
      }
      const resolvedModeId = modeId && this.transportModes[modeId] ? modeId : 'medium_truck';
      const mode = this.transportModes[resolvedModeId];
      if (mode && parsedQty > mode.capacityReams) {
        throw new Error(
          `Quantity ${parsedQty} exceeds ${mode.label} max capacity (${mode.capacityReams} reams).`
        );
      }
      const todayStr = new Date().toISOString().slice(0, 10);
      const targetDate = expectedDelivery || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      if (targetDate < todayStr) {
        throw new Error('Expected delivery date must be today or later.');
      }

      const resolvedType = productType || 'Paper & Office Supplies';
      const resolvedProduct = product || paperType || 'A4 Standard Reams';
      const resolvedSkuId = skuId || (DM.resolveSku ? DM.resolveSku(resolvedProduct, resolvedType) : 'SKU-A4');
      const newId = `DM-${this.nextIdNum++}`;
      originNode.stock = originNode.stock - parsedQty;

      const geo = DM.computeGeoPosition(origin, dest, 0.04);
      const nowStr = DM.formatTime();
      const shipment = {
        id: newId,
        skuId: resolvedSkuId,
        productType: resolvedType,
        product: resolvedProduct,
        cargo: `${parsedQty} ${resolvedProduct}`,
        qty: parsedQty,
        items: [
          {
            id: 1,
            skuId: resolvedSkuId,
            productType: resolvedType,
            product: resolvedProduct,
            qtyReams: parsedQty,
            sdgOverrideFlag: Boolean(sdgOverrideFlag)
          }
        ],
        origin,
        dest,
        modeId: resolvedModeId,
        modeLabel: mode ? mode.label : 'Medium Rigid Truck',
        isPooled: false,
        parentPoolId: null,
        carrier: carrier || 'Dunder Fleet Express',
        status: 'Dispatched',
        progress: 0.04,
        eta: '1h 35m',
        departureTime: new Date().toISOString(),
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
      this.addAuditEvent('order_created', `Dispatched ${newId} (${parsedQty} ${resolvedProduct}) via ${shipment.modeLabel}`, {
        branchId: origin,
        shipmentId: newId
      });
      if (sdgOverrideFlag) {
        const distKm = DM.computeDistanceKm ? DM.computeDistanceKm(origin, dest) : 220;
        const railCo2 = DM.computeCo2Kg ? DM.computeCo2Kg(parsedQty, distKm, 'rail') : 0;
        const chosenCo2 = DM.computeCo2Kg ? DM.computeCo2Kg(parsedQty, distKm, resolvedModeId) : 0;
        const penalty = Math.max(0, Number((chosenCo2 - railCo2).toFixed(2)));
        this.addAuditEvent(
          'override_carbon',
          `Carbon alert overridden on ${newId} (${shipment.modeLabel}, +${penalty} kg CO2 vs greener option)`,
          { branchId: origin, shipmentId: newId, co2DeltaKg: -penalty }
        );
      }
      this.recomputeRestock();
      this.recomputeSuppliers();
      return shipment;
    },

    poolOrder(parentShipmentId, { qty, productType, product, skuId, sdgOverrideFlag }) {
      const parent = this.shipments.find((item) => item.id === parentShipmentId);
      if (!parent) {
        throw new Error(`Parent shipment ${parentShipmentId} not found.`);
      }
      if (parent.status === 'Delivered' || parent.status === 'Missing Anomaly') {
        throw new Error(`Cannot pool with ${parentShipmentId} while status is ${parent.status}.`);
      }
      const parsedQty = Number(qty);
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        throw new Error('Quantity must be a positive number.');
      }
      const originNode = this.nodes[parent.origin];
      if (!originNode || parsedQty > originNode.stock) {
        throw new Error(
          `Insufficient stock at ${originNode ? originNode.name : parent.origin}: requested ${parsedQty}, available ${originNode ? originNode.stock : 0}.`
        );
      }
      const mode = this.transportModes[parent.modeId || 'medium_truck'] || { label: 'Medium Rigid Truck', capacityReams: 800 };
      const freeReams = Math.max(0, Number(mode.capacityReams || 800) - Number(parent.qty || 0));
      if (parsedQty > freeReams) {
        throw new Error(`Exceeds spare capacity on ${parent.id} (${freeReams} reams free).`);
      }

      const resolvedType = productType || parent.productType;
      const resolvedProduct = product || parent.product;
      const resolvedSkuId = skuId || (DM.resolveSku ? DM.resolveSku(resolvedProduct, resolvedType) : parent.skuId);

      originNode.stock -= parsedQty;
      parent.items = Array.isArray(parent.items) ? parent.items : [];
      parent.items.push({
        id: parent.items.length + 1,
        skuId: resolvedSkuId,
        productType: resolvedType,
        product: resolvedProduct,
        qtyReams: parsedQty,
        sdgOverrideFlag: Boolean(sdgOverrideFlag)
      });
      parent.qty += parsedQty;
      parent.isPooled = true;
      parent.cargo = `${parent.qty} reams (${parent.items.length} pooled orders)`;
      parent.lastUpdate = DM.formatTime();

      const distKm = DM.computeDistanceKm ? DM.computeDistanceKm(parent.origin, parent.dest) : 220;
      const soloCo2 = DM.computeCo2Kg ? DM.computeCo2Kg(parsedQty, distKm, parent.modeId || 'medium_truck') : 0;
      const co2Saved = Number((soloCo2 * 0.65).toFixed(2));
      this.co2SavedKg = Number((this.co2SavedKg + co2Saved).toFixed(2));

      pushBreadcrumb(parent, `Pooled +${parsedQty} (${resolvedProduct})`, parent.currentCity);
      this.addAuditEvent(
        'pool_join',
        `Pooled +${parsedQty} ${resolvedProduct} onto ${parent.id} (${parent.items.length} orders consolidated, saved ${co2Saved} kg CO2)`,
        { branchId: parent.origin, shipmentId: parent.id, co2DeltaKg: co2Saved }
      );
      this.recomputeRestock();
      return { shipment: parent, co2Saved };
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
        const routePlan = typeof DM.optimizeRoute === 'function'
          ? DM.optimizeRoute(s.origin, s.dest, s.qty, this, this.policies, s)
          : null;
        if (routePlan) {
          if (s.status !== 'Rerouted' && routePlan.deltaCo2Kg > 0) {
            this.co2SavedKg = Number((this.co2SavedKg + routePlan.deltaCo2Kg).toFixed(2));
          }
          s.modeId = routePlan.modeId;
          s.modeLabel = routePlan.modeLabel;
          s.alternatePath = routePlan.path;
          const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress, s.alternatePath);
          s.lat = geo.lat;
          s.lng = geo.lng;
          s.heading = DM.computeHeading(s.origin, s.dest, s.progress, s.alternatePath);
          s.speedKmh = (DM.TRANSPORT_MODES[routePlan.modeId] || DM.TRANSPORT_MODES.medium_truck).speedKmh;
          s.eta = routePlan.etaMins >= 60 ? `${Math.floor(routePlan.etaMins / 60)}h ${routePlan.etaMins % 60}m (opt)` : `${routePlan.etaMins}m (opt)`;
        } else {
          s.eta = 'Rerouted (55m)';
          s.speedKmh = 84;
        }
        s.status = 'Rerouted';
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
      this.recomputeSuppliers();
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
        const routePlan = typeof DM.optimizeRoute === 'function'
          ? DM.optimizeRoute(s.origin, s.dest, s.qty, this, this.policies, s)
          : null;
        if (routePlan) {
          if (s.status !== 'Rerouted' && routePlan.deltaCo2Kg > 0) {
            this.co2SavedKg = Number((this.co2SavedKg + routePlan.deltaCo2Kg).toFixed(2));
          }
          s.modeId = routePlan.modeId;
          s.modeLabel = routePlan.modeLabel;
          s.alternatePath = routePlan.path;
          const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress, s.alternatePath);
          s.lat = geo.lat;
          s.lng = geo.lng;
          s.heading = DM.computeHeading(s.origin, s.dest, s.progress, s.alternatePath);
          s.speedKmh = (DM.TRANSPORT_MODES[routePlan.modeId] || DM.TRANSPORT_MODES.medium_truck).speedKmh;
          s.eta = routePlan.etaMins >= 60 ? `${Math.floor(routePlan.etaMins / 60)}h ${routePlan.etaMins % 60}m (opt)` : `${routePlan.etaMins}m (opt)`;
        } else {
          s.eta = 'Rerouted (55m)';
          s.speedKmh = 84;
        }
        s.status = 'Rerouted';
        s.silentDrop = false;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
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
      this.recomputeSuppliers();
      return s;
    },

    upsertRestockItem({ branchId, productType, product, skuId, stockOnHand, deliveryDays, safetyDays }) {
      const resolvedSkuId = skuId || (DM.resolveSku ? DM.resolveSku(product, productType) : 'SKU-A4');
      const resolvedProduct = product || (DM.PRODUCTS_BY_SKU && DM.PRODUCTS_BY_SKU[resolvedSkuId] ? DM.PRODUCTS_BY_SKU[resolvedSkuId].name : 'A4 Standard Reams');
      const resolvedType = productType || (DM.PRODUCTS_BY_SKU && DM.PRODUCTS_BY_SKU[resolvedSkuId] ? DM.PRODUCTS_BY_SKU[resolvedSkuId].productType : 'Paper & Office Supplies');
      const id = `${branchId}::${resolvedProduct}`;
      const idx = this.restockItems.findIndex((r) => r.id === id);
      const existing = idx >= 0 ? this.restockItems[idx] : null;
      const base = {
        id,
        branchId,
        skuId: resolvedSkuId,
        productType: resolvedType,
        product: resolvedProduct,
        stockOnHand: Math.max(0, Number(stockOnHand || 0)),
        deliveryDays: Math.max(1, Number(deliveryDays || 2)),
        safetyDays: Math.max(0, Number(safetyDays || 2)),
        avgDailyUsage: existing ? existing.avgDailyUsage : 0
      };
      if (idx >= 0) this.restockItems[idx] = base;
      else this.restockItems.push(base);
      this.addAuditEvent('stock_count', `Updated stock count for ${resolvedProduct} at ${branchId} to ${base.stockOnHand} units`, {
        branchId
      });
      this.recomputeRestock();
      return this.restockItems.find((r) => r.id === id);
    },

    logRestockUsage(restockId, qtyUsed) {
      const used = Number(qtyUsed);
      if (!Number.isFinite(used) || used <= 0) {
        throw new Error('Usage quantity must be a positive number.');
      }
      let idx = this.restockItems.findIndex((r) => r.id === restockId);
      if (idx < 0) {
        const [branchId, productName] = String(restockId || '').split('::');
        if (!branchId || !this.nodes[branchId] || !productName) return null;
        const resolvedSku = DM.resolveSku ? DM.resolveSku(productName) : 'SKU-101';
        const prodDef = (DM.PRODUCTS_BY_SKU || {})[resolvedSku] || { productType: 'Paper & Office Supplies', name: productName };
        this.restockItems.push({
          id: `${branchId}::${prodDef.name}`,
          branchId,
          skuId: resolvedSku,
          productType: prodDef.productType,
          product: prodDef.name,
          stockOnHand: 0,
          deliveryDays: 2,
          safetyDays: 2,
          avgDailyUsage: 0
        });
        idx = this.restockItems.length - 1;
      }
      const item = this.restockItems[idx];
      item.avgDailyUsage = item.avgDailyUsage > 0 ? Number(((item.avgDailyUsage + used) / 2).toFixed(1)) : used;
      this.usageLogs.unshift({
        logId: Date.now(),
        branchId: item.branchId,
        skuId: item.skuId || (DM.resolveSku ? DM.resolveSku(item.product, item.productType) : 'SKU-101'),
        product: item.product,
        qtyUsed: used,
        loggedDate: new Date().toISOString().slice(0, 10),
        loggedAt: DM.formatTime()
      });
      if (this.usageLogs.length > 60) this.usageLogs.length = 60;
      this.addAuditEvent('usage_log', `Logged ${used} units usage for ${item.product} (avg ${item.avgDailyUsage}/day)`, {
        branchId: item.branchId
      });
      this.recomputeRestock();
      return this.restockItems.find((r) => r.id === item.id);
    },

    stepSimulation(now = Date.now()) {
      const events = [];
      const timeoutMs = DM.HEARTBEAT_TIMEOUT_MS || 12000;
      const autoFlagHeartbeat = !this.policies || this.policies.autoFlagHeartbeat !== false;

      // 1. Check heartbeat timeouts on active shipments (if policy enabled)
      if (autoFlagHeartbeat) {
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
      }

      // Optional Auto-Simulate Usage (OFF by default so demo stock stays stable)
      if (this.policies && this.policies.autoSimulateUsage) {
        for (const r of this.restockItems) {
          if (r.avgDailyUsage > 0 && r.stockOnHand > 0) {
            const stepBurn = Math.max(1, Math.round(r.avgDailyUsage * 0.04));
            r.stockOnHand = Math.max(0, r.stockOnHand - stepBurn);
          }
        }
      }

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
          const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress, s.alternatePath);
          s.lat = geo.lat;
          s.lng = geo.lng;
          s.heading = DM.computeHeading(s.origin, s.dest, s.progress, s.alternatePath);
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
      this.recomputeSuppliers();
      return events;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
