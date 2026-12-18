// ============================================================
// Static Network Topology, Status Styles & Seed Shipments
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  DM.formatTime = function formatTime(date = new Date()) {
    return date.toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  DM.HEARTBEAT_TIMEOUT_MS = 12000;

  DM.MAP_CONFIG = {
    defaultMode: 'geo', // 'geo' (OpenStreetMap) | 'svg' (Topology)
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    fallbackTileUrls: [
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
    ],
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    initialCenter: [14.8, 76.1],
    initialZoom: 7,
    minZoom: 6,
    maxZoom: 18,
    maxBounds: [
      [10.5, 72.5],
      [19.5, 79.8]
    ]
  };

  DM.NETWORK_NODES = {
    central: {
      id: 'central',
      name: 'Central Warehouse (Bengaluru)',
      short: 'BLR-WH',
      x: 545,
      y: 265,
      lat: 12.9716,
      lng: 77.5946,
      stock: 4200,
      capacity: 5000,
      role: 'Distribution Hub'
    },
    mysuru: {
      id: 'mysuru',
      name: 'Mysuru',
      short: 'MYS',
      x: 440,
      y: 325,
      lat: 12.2958,
      lng: 76.6394,
      stock: 1150,
      capacity: 2000,
      role: 'Regional Branch'
    },
    mangaluru: {
      id: 'mangaluru',
      name: 'Mangaluru',
      short: 'IXE',
      x: 235,
      y: 280,
      lat: 12.9141,
      lng: 74.8560,
      stock: 680,
      capacity: 1600,
      role: 'Regional Branch'
    },
    hubballi: {
      id: 'hubballi',
      name: 'Hubballi',
      short: 'HBX',
      x: 285,
      y: 135,
      lat: 15.3647,
      lng: 75.1240,
      stock: 1420,
      capacity: 2000,
      role: 'Regional Branch'
    },
    kalaburagi: {
      id: 'kalaburagi',
      name: 'Kalaburagi',
      short: 'KLB',
      x: 475,
      y: 65,
      lat: 17.3297,
      lng: 76.8343,
      stock: 490,
      capacity: 1500,
      role: 'Regional Branch'
    }
  };

  DM.computeGeoPosition = function computeGeoPosition(originId, destId, progress) {
    const n1 = DM.NETWORK_NODES[originId];
    const n2 = DM.NETWORK_NODES[destId];
    if (!n1 || !n2) return { lat: 12.9716, lng: 77.5946 };
    const t = Math.max(0, Math.min(1, progress));
    return {
      lat: Number((n1.lat + (n2.lat - n1.lat) * t).toFixed(4)),
      lng: Number((n1.lng + (n2.lng - n1.lng) * t).toFixed(4))
    };
  };

  DM.computeHeading = function computeHeading(originId, destId) {
    const n1 = DM.NETWORK_NODES[originId];
    const n2 = DM.NETWORK_NODES[destId];
    if (!n1 || !n2) return 'N 0°';
    const dLng = ((n2.lng - n1.lng) * Math.PI) / 180;
    const lat1 = (n1.lat * Math.PI) / 180;
    const lat2 = (n2.lat * Math.PI) / 180;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    const deg = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const compass = dirs[Math.round(deg / 45) % 8];
    return `${compass} ${deg}°`;
  };

  DM.NETWORK_EDGES = [
    ['central', 'mysuru'],
    ['central', 'mangaluru'],
    ['central', 'hubballi'],
    ['central', 'kalaburagi'],
    ['mysuru', 'mangaluru'],
    ['mangaluru', 'hubballi'],
    ['hubballi', 'kalaburagi'],
    ['mysuru', 'hubballi']
  ];

  DM.TRANSPORT_MODES = {
    air: {
      modeId: 'air',
      label: 'Air Cargo',
      capacityReams: 800,
      speedKmh: 480,
      costPerKm: 42.0,
      co2FactorKgPerTkm: 0.80
    },
    van: {
      modeId: 'van',
      label: 'Light Van',
      capacityReams: 200,
      speedKmh: 65,
      costPerKm: 12.5,
      co2FactorKgPerTkm: 0.18
    },
    medium_truck: {
      modeId: 'medium_truck',
      label: 'Medium Rigid Truck',
      capacityReams: 800,
      speedKmh: 58,
      costPerKm: 18.0,
      co2FactorKgPerTkm: 0.11
    },
    heavy_truck: {
      modeId: 'heavy_truck',
      label: 'Heavy Freight Truck',
      capacityReams: 2500,
      speedKmh: 52,
      costPerKm: 26.0,
      co2FactorKgPerTkm: 0.079
    },
    rail: {
      modeId: 'rail',
      label: 'Rail Freight',
      capacityReams: 5000,
      speedKmh: 72,
      costPerKm: 14.0,
      co2FactorKgPerTkm: 0.026
    }
  };

  DM.PRODUCT_CATALOG = {
    'Paper & Office Supplies': ['A4 Standard Reams', 'Letter Gloss Reams', 'Cardstock Pro Reams', 'Recycled Eco Reams'],
    Electronics: ['Laptops', 'Smart TVs', 'Smartphones', 'LED Monitors'],
    'Household Appliances': ['Refrigerators', 'Washing Machines', 'Microwave Ovens', 'Air Conditioners'],
    Furniture: ['Beds', 'Sofas', 'Office Desks', 'Dining Tables'],
    Kitchenware: ['Cookware Sets', 'Mixer Grinders', 'Dinnerware', 'Water Purifiers'],
    Clothing: ['Winter Jackets', 'Denim Jeans', 'Cotton Shirts', 'Running Shoes']
  };

  DM.PRODUCTS_BY_SKU = {};
  DM.SKU_BY_PRODUCT_NAME = {};
  Object.entries(DM.PRODUCT_CATALOG).forEach(([pType, names], catIdx) => {
    names.forEach((name, itemIdx) => {
      const skuId = `SKU-${catIdx + 1}${String(itemIdx + 1).padStart(2, '0')}`;
      DM.PRODUCTS_BY_SKU[skuId] = {
        skuId,
        productType: pType,
        name,
        weightKgPerReam: 2.5
      };
      DM.SKU_BY_PRODUCT_NAME[name.toLowerCase()] = skuId;
    });
  });

  DM.resolveSku = function resolveSku(productName, productType) {
    if (!productName) return 'SKU-101';
    if (DM.PRODUCTS_BY_SKU[productName]) return productName;
    const key = String(productName).trim().toLowerCase();
    if (DM.SKU_BY_PRODUCT_NAME[key]) return DM.SKU_BY_PRODUCT_NAME[key];
    if (key.includes('a4')) return 'SKU-101';
    if (key.includes('gloss')) return 'SKU-102';
    if (key.includes('cardstock')) return 'SKU-103';
    if (key.includes('recycled') || key.includes('eco')) return 'SKU-104';
    const slug = String(productName)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 12);
    const dynamicId = `SKU-${slug || 'CUSTOM'}`;
    if (!DM.PRODUCTS_BY_SKU[dynamicId]) {
      DM.PRODUCTS_BY_SKU[dynamicId] = {
        skuId: dynamicId,
        productType: productType || 'Paper & Office Supplies',
        name: productName,
        weightKgPerReam: 2.5
      };
      DM.SKU_BY_PRODUCT_NAME[key] = dynamicId;
    }
    return dynamicId;
  };

  DM.computeDistanceKm = function computeDistanceKm(originId, destId) {
    const n1 = DM.NETWORK_NODES[originId];
    const n2 = DM.NETWORK_NODES[destId];
    if (!n1 || !n2 || originId === destId) return 0;
    const R = 6371;
    const dLat = ((n2.lat - n1.lat) * Math.PI) / 180;
    const dLng = ((n2.lng - n1.lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((n1.lat * Math.PI) / 180) *
        Math.cos((n2.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.max(1, Math.round(R * c));
  };

  DM.computeCo2Kg = function computeCo2Kg(qtyReams, distanceKm, modeId, weightKgPerReam = 2.5) {
    const mode = DM.TRANSPORT_MODES[modeId] || DM.TRANSPORT_MODES.medium_truck;
    const tonnes = (Number(qtyReams || 0) * Number(weightKgPerReam || 2.5)) / 1000;
    return Number((tonnes * Number(distanceKm || 0) * mode.co2FactorKgPerTkm).toFixed(2));
  };

  DM.findPoolCandidates = function findPoolCandidates(originId, destId, qty, shipments) {
    if (!originId || !destId || originId === destId) return [];
    const reqQty = Number(qty || 0);
    return (shipments || [])
      .filter((s) => s.status !== 'Delivered' && s.origin === originId && s.dest === destId && (s.progress || 0) < 0.65)
      .map((s) => {
        const mode = DM.TRANSPORT_MODES[s.modeId] || DM.TRANSPORT_MODES.medium_truck;
        const usedQty = Number(s.qty || 0);
        const freeReams = Math.max(0, mode.capacityReams - usedQty);
        return { shipment: s, mode, freeReams };
      })
      .filter((c) => c.freeReams >= reqQty)
      .sort((a, b) => b.freeReams - a.freeReams);
  };

  DM.computePreOrderPreview = function computePreOrderPreview({
    originId,
    destId,
    skuId,
    productName,
    qty,
    modeId,
    inventoryItems,
    shipments
  }) {
    const reqQty = Math.max(0, Number(qty || 0));
    const resolvedSku = DM.resolveSku(skuId || productName);
    const prod = DM.PRODUCTS_BY_SKU[resolvedSku] || { name: productName || 'A4 Standard Reams', weightKgPerReam: 2.5 };
    const mode = DM.TRANSPORT_MODES[modeId] || DM.TRANSPORT_MODES.medium_truck;
    const distanceKm = DM.computeDistanceKm(originId, destId);
    const co2Kg = DM.computeCo2Kg(reqQty, distanceKm, mode.modeId, prod.weightKgPerReam);

    const inv = (inventoryItems || []).find(
      (r) =>
        r.branchId === destId &&
        (r.skuId === resolvedSku || String(r.product || '').toLowerCase() === prod.name.toLowerCase())
    );
    const stockOnHand = inv ? Number(inv.stockOnHand || 0) : 0;
    const avgDailyUsage = inv ? Number(inv.avgDailyUsage || 0) : 0;
    const leadDays = inv ? Number(inv.leadDays ?? inv.deliveryDays ?? 2) : 2;
    const safetyDays = inv ? Number(inv.safetyDays ?? 2) : 2;
    const incomingQty = (shipments || [])
      .filter(
        (s) =>
          s.status !== 'Delivered' &&
          s.dest === destId &&
          (s.skuId === resolvedSku ||
            String(s.product || '').toLowerCase() === prod.name.toLowerCase() ||
            (Array.isArray(s.items) && s.items.some((it) => it.skuId === resolvedSku)))
      )
      .reduce((sum, s) => {
        if (Array.isArray(s.items) && s.items.length > 0) {
          const matching = s.items.filter((it) => it.skuId === resolvedSku);
          return sum + matching.reduce((mSum, it) => mSum + Number(it.qtyReams || 0), 0);
        }
        return sum + Number(s.qty || 0);
      }, 0);

    const recommendedQty = Math.max(
      0,
      Math.ceil(avgDailyUsage * (leadDays + safetyDays) - (stockOnHand + incomingQty))
    );
    const excessQty = Math.max(0, reqQty - recommendedQty);

    const poolCandidates = DM.findPoolCandidates(originId, destId, reqQty, shipments);
    const bestPool = poolCandidates[0] || null;

    // Next greener mode that fits reqQty
    const greenerModes = Object.values(DM.TRANSPORT_MODES)
      .filter((m) => m.capacityReams >= reqQty && m.co2FactorKgPerTkm < mode.co2FactorKgPerTkm)
      .sort((a, b) => b.co2FactorKgPerTkm - a.co2FactorKgPerTkm);
    const nextGreenerMode = greenerModes[0] || null;
    const greenerRailOrBest = greenerModes[greenerModes.length - 1] || null;

    let carbonAlert = null;
    if (reqQty > 0 && distanceKm > 0) {
      if (bestPool) {
        // Pooling splits trip emissions across existing run (~45% incremental emission saved)
        const pooledCo2 = Number((co2Kg * 0.55).toFixed(2));
        const savedKg = Number((co2Kg - pooledCo2).toFixed(2));
        if (savedKg >= 0.5) {
          carbonAlert = {
            kind: 'pool',
            penaltyKg: savedKg,
            savedKg,
            targetLabel: `Pool with ${bestPool.shipment.id} (${bestPool.freeReams} reams free)`,
            poolShipmentId: bestPool.shipment.id,
            greenerModeId: bestPool.mode.modeId
          };
        }
      }
      if (!carbonAlert && nextGreenerMode) {
        const greenerCo2 = DM.computeCo2Kg(reqQty, distanceKm, nextGreenerMode.modeId, prod.weightKgPerReam);
        const penaltyKg = Number((co2Kg - greenerCo2).toFixed(2));
        if (penaltyKg >= 0.5) {
          const maxSavedCo2 = greenerRailOrBest
            ? Number((co2Kg - DM.computeCo2Kg(reqQty, distanceKm, greenerRailOrBest.modeId, prod.weightKgPerReam)).toFixed(2))
            : penaltyKg;
          carbonAlert = {
            kind: 'mode',
            penaltyKg,
            savedKg: penaltyKg,
            bestSavedKg: maxSavedCo2,
            targetLabel: nextGreenerMode.label,
            greenerModeId: nextGreenerMode.modeId
          };
        }
      }
    }

    const projectedCoverageDays =
      avgDailyUsage > 0 ? Number(((stockOnHand + incomingQty + reqQty) / avgDailyUsage).toFixed(1)) : null;

    return {
      skuId: resolvedSku,
      productName: prod.name,
      distanceKm,
      mode,
      co2Kg,
      stockOnHand,
      avgDailyUsage,
      leadDays,
      safetyDays,
      incomingQty,
      recommendedQty,
      excessQty,
      projectedCoverageDays,
      bestPool,
      nextGreenerMode,
      carbonAlert
    };
  };

  DM.INITIAL_RESTOCK_DEFAULTS = {
    'mysuru::A4 Standard Reams': { stockOnHand: 90, deliveryDays: 2, safetyDays: 2, avgDailyUsage: 60 },
    'kalaburagi::Letter Gloss Reams': { stockOnHand: 110, deliveryDays: 3, safetyDays: 2, avgDailyUsage: 45 },
    'hubballi::Cardstock Pro Reams': { stockOnHand: 40, deliveryDays: 2, safetyDays: 2, avgDailyUsage: 25 },
    'hubballi::Recycled Eco Reams': { stockOnHand: 320, deliveryDays: 2, safetyDays: 2, avgDailyUsage: 30 },
    'kalaburagi::A4 Standard Reams': { stockOnHand: 140, deliveryDays: 2, safetyDays: 2, avgDailyUsage: 50 }
  };

  DM.STATUS_LIST = [
    'All',
    'Dispatched',
    'In Transit',
    'Out for Delivery',
    'Delayed',
    'Missing Anomaly',
    'Rerouted',
    'Delivered'
  ];

  DM.STATUS_STYLES = {
    'Scheduled':        { bg: 'bg-slate-500/20',  text: 'text-slate-300',  border: 'border-slate-500/40',  hex: '#94a3b8' },
    'Dispatched':       { bg: 'bg-blue-500/20',   text: 'text-blue-300',   border: 'border-blue-500/40',   hex: '#3b82f6' },
    'In Transit':       { bg: 'bg-blue-500/20',   text: 'text-blue-400',   border: 'border-blue-500/40',   hex: '#3b82f6' },
    'Out for Delivery': { bg: 'bg-blue-500/25',   text: 'text-blue-300',   border: 'border-blue-400/50',   hex: '#3b82f6' },
    'Delayed':          { bg: 'bg-amber-500/20',  text: 'text-amber-400',  border: 'border-amber-500/40',  hex: '#f59e0b' },
    'Missing Anomaly':  { bg: 'bg-red-500/20',    text: 'text-red-400',    border: 'border-red-500/50',    hex: '#ef4444' },
    'Rerouted':         { bg: 'bg-purple-500/20', text: 'text-purple-400', border: 'border-purple-500/40', hex: '#a855f7' },
    'Delivered':        { bg: 'bg-green-500/20',  text: 'text-green-400',  border: 'border-green-500/40',  hex: '#22c55e' }
  };

  function enrichInitialShipment(s) {
    const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress);
    const now = Date.now();
    const isMissing = s.status === 'Missing Anomaly';
    const isDone = s.status === 'Delivered';
    const mode = DM.TRANSPORT_MODES[s.modeId || 'medium_truck'] || DM.TRANSPORT_MODES.medium_truck;
    const speedKmh = isMissing || isDone ? 0 : s.status === 'Delayed' ? Math.round(mode.speedKmh * 0.55) : mode.speedKmh;
    const originName = DM.NETWORK_NODES[s.origin]?.name || s.origin;
    const destName = DM.NETWORK_NODES[s.dest]?.name || s.dest;
    const currentCity = s.currentCity || (isDone ? destName : s.progress < 0.2 ? originName : `En route (${originName} → ${destName})`);
    const defaultDate = new Date(now + 86400000).toISOString().slice(0, 10);
    const skuId = s.skuId || DM.resolveSku(s.product, s.productType);

    return {
      ...s,
      skuId,
      modeId: mode.modeId,
      modeLabel: mode.label,
      isPooled: Boolean(s.isPooled),
      parentPoolId: s.parentPoolId || null,
      items: s.items || [
        {
          skuId,
          productType: s.productType,
          product: s.product,
          qtyReams: s.qty,
          sdgOverrideFlag: false
        }
      ],
      lat: geo.lat,
      lng: geo.lng,
      speedKmh,
      heading: DM.computeHeading(s.origin, s.dest),
      currentCity,
      departureTime: s.departureTime || s.lastUpdate,
      expectedDelivery: s.expectedDelivery || defaultDate,
      silentDrop: false,
      lastHeartbeat: isMissing ? now - (DM.HEARTBEAT_TIMEOUT_MS + 2000) : now,
      heartbeatLost: isMissing,
      breadcrumbs: [
        {
          progress: s.progress,
          lat: geo.lat,
          lng: geo.lng,
          speedKmh,
          city: currentCity,
          status: s.status,
          time: s.lastUpdate
        }
      ]
    };
  }

  DM.computeSdgBreakdown = function computeSdgBreakdown(state = {}) {
    const shipments = Array.isArray(state.shipments) ? state.shipments : [];
    const nodes = state.nodes || DM.NETWORK_NODES;
    const auditEvents = Array.isArray(state.auditEvents) ? state.auditEvents : [];
    const todayStr = new Date().toISOString().slice(0, 10);

    // --------------------------------------------------------
    // SDG 9: Network Resilience (%)
    // --------------------------------------------------------
    const totalDemand = shipments.length;
    let fulfilledDemand = 0;
    let deliveredCount = 0;
    let onTimeActiveCount = 0;
    const penaltyItems = [];

    shipments.forEach((s) => {
      const originShort = nodes[s.origin]?.short || s.origin;
      const destShort = nodes[s.dest]?.short || s.dest;
      const isMissing = s.status === 'Missing Anomaly';
      const isDelayed = s.status === 'Delayed';
      const isOverdue = Boolean(s.status !== 'Delivered' && s.expectedDelivery && s.expectedDelivery < todayStr);

      if (isMissing) {
        fulfilledDemand += 0.2;
        penaltyItems.push({
          id: s.id,
          route: `${originShort} → ${destShort}`,
          status: 'Missing Anomaly',
          penalty: 0.8,
          reason: 'Telemetry signal timeout (-0.80 weight)'
        });
      } else if (isDelayed || isOverdue) {
        fulfilledDemand += 0.75;
        penaltyItems.push({
          id: s.id,
          route: `${originShort} → ${destShort}`,
          status: isDelayed ? 'Delayed' : 'Overdue',
          penalty: 0.25,
          reason: isDelayed ? `${s.eta || 'Transit lag'} (-0.25 weight)` : `Past ${s.expectedDelivery} (-0.25 weight)`
        });
      } else {
        fulfilledDemand += 1.0;
        if (s.status === 'Delivered') deliveredCount += 1;
        else onTimeActiveCount += 1;
      }
    });

    fulfilledDemand = Number(fulfilledDemand.toFixed(2));
    const scorePct =
      totalDemand === 0 ? 100 : Math.max(0, Math.round((fulfilledDemand / totalDemand) * 100));

    const sdg9 = {
      scorePct,
      fulfilledDemand,
      totalDemand,
      deliveredCount,
      onTimeActiveCount,
      penaltyItems
    };

    // --------------------------------------------------------
    // SDG 12: Reams Saved (count)
    // --------------------------------------------------------
    const totalReamsSaved = Math.max(0, Math.round(Number(state.unitsRebalanced ?? 1450)));
    const deliveredShipments = shipments.filter((s) => s.status === 'Delivered');
    const deliveredSum = deliveredShipments.reduce((sum, s) => sum + Math.round(Number(s.qty || 0)), 0);
    const overstockPenalties = 0;
    const baselineReams = Math.max(0, totalReamsSaved + overstockPenalties - deliveredSum);

    const sdg12Rows = [];
    if (baselineReams > 0 || deliveredShipments.length === 0) {
      sdg12Rows.push({
        label: 'Baseline Reams (Prior Consolidated Savings)',
        detail: 'Historical branch rebalancing buffer',
        delta: baselineReams,
        kind: 'baseline'
      });
    }
    deliveredShipments.forEach((s) => {
      const originName = nodes[s.origin]?.short || s.origin;
      const destName = nodes[s.dest]?.short || s.dest;
      sdg12Rows.push({
        label: `${s.id} (${originName} → ${destName})`,
        detail: `${s.product || s.cargo} · Delivered`,
        delta: Math.round(Number(s.qty || 0)),
        kind: 'delivered'
      });
    });

    const reconciledTotal12 = baselineReams + deliveredSum - overstockPenalties;
    const sdg12 = {
      total: reconciledTotal12,
      baselineReams,
      deliveredSum,
      overstockPenalties,
      rows: sdg12Rows
    };

    // --------------------------------------------------------
    // SDG 13: CO2 Saved (kg)
    // --------------------------------------------------------
    const rawTotalCo2 = Number(Number(state.co2SavedKg ?? 312).toFixed(2));
    const sdg13Rows = [];
    const rerouteEvents = new Set();

    // 1) Itemize pool_join and reroute events recorded in auditEvents
    auditEvents.forEach((ev) => {
      const delta = Number(ev.co2DeltaKg || 0);
      if (delta <= 0) return;
      const ship = shipments.find((s) => s.id === ev.shipmentId);
      const modeLabel = ship ? ship.modeLabel || (DM.TRANSPORT_MODES[ship.modeId]?.label) || 'Truck' : 'Corridor';
      if (ev.eventType === 'reroute') {
        rerouteEvents.add(ev.shipmentId);
        const distKm = ship ? DM.computeDistanceKm(ship.origin, ship.dest) : 250;
        const actualKg = ship ? DM.computeCo2Kg(ship.qty, distKm, ship.modeId) : 24.0;
        const baselineKg = Number((actualKg + delta).toFixed(2));
        sdg13Rows.push({
          idLabel: `${ev.shipmentId || 'SYS'} · Reroute`,
          mode: modeLabel,
          baselineKg,
          actualKg,
          savedKg: Number(delta.toFixed(2))
        });
      } else if (ev.eventType === 'pool_join') {
        const baselineKg = Number((delta / 0.45).toFixed(2));
        const actualKg = Number((baselineKg - delta).toFixed(2));
        sdg13Rows.push({
          idLabel: `${ev.shipmentId || 'POOL'} · Corridor Pool`,
          mode: modeLabel,
          baselineKg,
          actualKg,
          savedKg: Number(delta.toFixed(2))
        });
      }
    });

    // 2) Include any active/seeded Rerouted shipment not yet represented in auditEvents
    shipments.forEach((s) => {
      if (s.status === 'Rerouted' && !rerouteEvents.has(s.id)) {
        const distKm = DM.computeDistanceKm(s.origin, s.dest);
        const actualKg = DM.computeCo2Kg(s.qty, distKm, s.modeId);
        const savedKg = 18;
        sdg13Rows.push({
          idLabel: `${s.id} · Eco Reroute`,
          mode: s.modeLabel || (DM.TRANSPORT_MODES[s.modeId]?.label) || 'Truck',
          baselineKg: Number((actualKg + savedKg).toFixed(2)),
          actualKg,
          savedKg
        });
      }
    });

    // 3) Include Rail Freight modal shifts vs Medium Rigid Truck baseline (capped so row sum matches rawTotalCo2)
    let runningSum = sdg13Rows.reduce((sum, r) => sum + r.savedKg, 0);
    shipments.forEach((s) => {
      if (s.modeId !== 'rail') return;
      const distKm = DM.computeDistanceKm(s.origin, s.dest);
      const baselineKg = DM.computeCo2Kg(s.qty, distKm, 'medium_truck');
      const actualKg = DM.computeCo2Kg(s.qty, distKm, 'rail');
      const savedKg = Number(Math.max(0, baselineKg - actualKg).toFixed(2));
      if (savedKg > 0 && runningSum + savedKg <= rawTotalCo2 + 0.001) {
        sdg13Rows.push({
          idLabel: `${s.id} · Rail Shift`,
          mode: 'Rail Freight',
          baselineKg,
          actualKg,
          savedKg
        });
        runningSum = Number((runningSum + savedKg).toFixed(2));
      }
    });

    // 4) Residual historical baseline savings so Sigma(Baseline - Actual) equals rawTotalCo2 exactly
    const remainingCo2 = Number((rawTotalCo2 - runningSum).toFixed(2));
    if (remainingCo2 > 0) {
      const actualHist = Number((remainingCo2 * 1.15).toFixed(2));
      const baseHist = Number((actualHist + remainingCo2).toFixed(2));
      sdg13Rows.unshift({
        idLabel: 'Baseline · Prior Shift & Pooling',
        mode: 'Fleet Multi-Modal',
        baselineKg: baseHist,
        actualKg: actualHist,
        savedKg: remainingCo2
      });
    } else if (remainingCo2 < 0 && sdg13Rows.length > 0) {
      // Trim excess proportionally if totalKg was lower than sum of rows
      let excess = Math.abs(remainingCo2);
      for (let i = sdg13Rows.length - 1; i >= 0 && excess > 0; i -= 1) {
        const take = Math.min(excess, sdg13Rows[i].savedKg);
        sdg13Rows[i].savedKg = Number((sdg13Rows[i].savedKg - take).toFixed(2));
        sdg13Rows[i].baselineKg = Number((sdg13Rows[i].actualKg + sdg13Rows[i].savedKg).toFixed(2));
        excess = Number((excess - take).toFixed(2));
      }
    }

    const overrideCount = auditEvents.filter((e) => e.eventType === 'override_carbon').length;
    const totalBaselineKg = Number(sdg13Rows.reduce((s, r) => s + r.baselineKg, 0).toFixed(2));
    const totalActualKg = Number(sdg13Rows.reduce((s, r) => s + r.actualKg, 0).toFixed(2));
    const totalSavedKg = Number(sdg13Rows.reduce((s, r) => s + r.savedKg, 0).toFixed(2));
    const totalDisplay = Number.isInteger(totalSavedKg) ? String(totalSavedKg) : String(totalSavedKg);

    const sdg13 = {
      totalKg: totalSavedKg,
      totalDisplay,
      totalBaselineKg,
      totalActualKg,
      overrideCount,
      rows: sdg13Rows
    };

    return { sdg9, sdg12, sdg13 };
  };

  DM.DEFAULT_SUPPLIERS = [
    { supplierId: 'SUP-DFE', name: 'Dunder Fleet Express' },
    { supplierId: 'SUP-DPH', name: 'Deccan Paper Haulers' },
    { supplierId: 'SUP-MFC', name: 'Malnad Freight Co.' },
    { supplierId: 'SUP-KVL', name: 'Kaveri Logistics' }
  ];

  DM.resolveSupplierId = function resolveSupplierId(carrierName) {
    const clean = String(carrierName || 'Dunder Fleet Express').trim();
    const match = DM.DEFAULT_SUPPLIERS.find(
      (s) => s.name.toLowerCase() === clean.toLowerCase()
    );
    if (match) return match.supplierId;
    const slug = clean
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 12);
    return `SUP-${slug || 'CUSTOM'}`;
  };

  DM.parseShipmentDelayHours = function parseShipmentDelayHours(shipment) {
    if (!shipment) return 0;
    const etaStr = String(shipment.eta || '');
    const minsMatch = etaStr.match(/\+(\d+)\s*m/i);
    if (minsMatch) {
      return Number((Number(minsMatch[1]) / 60).toFixed(2));
    }
    const hrsMatch = etaStr.match(/\+(\d+(?:\.\d+)?)\s*h/i);
    if (hrsMatch) {
      return Number(Number(hrsMatch[1]).toFixed(2));
    }
    if (shipment.status === 'Delayed') {
      return 0.75;
    }
    return 0;
  };

  DM.computeSupplierScorecard = function computeSupplierScorecard(shipments = []) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const byName = new Map();

    for (const def of DM.DEFAULT_SUPPLIERS) {
      byName.set(def.name, {
        supplierId: def.supplierId,
        name: def.name,
        shipments: []
      });
    }

    for (const s of shipments || []) {
      const name = String(s.carrier || 'Dunder Fleet Express').trim();
      if (!byName.has(name)) {
        byName.set(name, {
          supplierId: DM.resolveSupplierId(name),
          name,
          shipments: []
        });
      }
      byName.get(name).shipments.push(s);
    }

    const list = [];
    for (const entry of byName.values()) {
      const rows = entry.shipments;
      const totalShipments = rows.length;
      let deliveredOnTime = 0;
      let delayedCount = 0;
      let missingAnomalyCount = 0;
      let reroutedCount = 0;
      let totalDelayHrs = 0;

      for (const s of rows) {
        const isOverdue = Boolean(
          s.status !== 'Delivered' && s.expectedDelivery && s.expectedDelivery < todayStr
        );
        if (s.status === 'Missing Anomaly') {
          missingAnomalyCount += 1;
        } else if (s.status === 'Delayed' || isOverdue) {
          delayedCount += 1;
          totalDelayHrs += DM.parseShipmentDelayHours(s) || 1.0;
        } else if (s.status === 'Delivered') {
          deliveredOnTime += 1;
        } else if (s.status === 'Rerouted') {
          reroutedCount += 1;
        }
      }

      const onTimeRatePct =
        totalShipments > 0
          ? Number(((deliveredOnTime / totalShipments) * 100).toFixed(1))
          : 100;
      const avgDelayHrs =
        totalShipments > 0 ? Number((totalDelayHrs / totalShipments).toFixed(2)) : 0;

      let reliabilityScore = 100;
      if (totalShipments > 0) {
        const delayRatio = delayedCount / totalShipments;
        const missingRatio = missingAnomalyCount / totalShipments;
        const raw =
          100 -
          delayRatio * 30 -
          delayedCount * 5 -
          missingRatio * 65 -
          missingAnomalyCount * 15 +
          (reroutedCount > 0 ? Math.min(4, reroutedCount * 2) : 0) +
          (deliveredOnTime > 0 ? Math.min(5, deliveredOnTime * 2) : 0);
        reliabilityScore = Math.max(0, Math.min(100, Math.round(raw)));
      }

      const trustTier =
        reliabilityScore >= 85
          ? 'Trusted'
          : reliabilityScore >= 60
            ? 'Watchlist'
            : 'Critical Risk';

      list.push({
        supplierId: entry.supplierId,
        name: entry.name,
        totalShipments,
        deliveredOnTime,
        delayedCount,
        missingAnomalyCount,
        onTimeRatePct,
        avgDelayHrs,
        reliabilityScore,
        trustTier
      });
    }

    list.sort((a, b) => b.reliabilityScore - a.reliabilityScore || a.name.localeCompare(b.name));
    return list;
  };

  DM.INITIAL_SHIPMENTS = [
    {
      id: 'DM-101',
      productType: 'Paper & Office Supplies',
      product: 'A4 Standard Reams',
      cargo: '500 A4 Standard Reams',
      qty: 500,
      origin: 'central',
      dest: 'mysuru',
      modeId: 'medium_truck',
      carrier: 'Dunder Fleet Express',
      status: 'In Transit',
      progress: 0.42,
      eta: '1h 15m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-102',
      productType: 'Paper & Office Supplies',
      product: 'Letter Gloss Reams',
      cargo: '350 Letter Gloss Reams',
      qty: 350,
      origin: 'central',
      dest: 'kalaburagi',
      modeId: 'heavy_truck',
      carrier: 'Deccan Paper Haulers',
      status: 'Delayed',
      progress: 0.65,
      eta: '2h 40m (+45m)',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-103',
      productType: 'Paper & Office Supplies',
      product: 'Cardstock Pro Reams',
      cargo: '300 Cardstock Pro Reams',
      qty: 300,
      origin: 'mangaluru',
      dest: 'hubballi',
      modeId: 'medium_truck',
      carrier: 'Malnad Freight Co.',
      status: 'Missing Anomaly',
      progress: 0.51,
      eta: 'UNKNOWN (GPS Lost)',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-104',
      productType: 'Paper & Office Supplies',
      product: 'Recycled Eco Reams',
      cargo: '400 Recycled Eco Reams',
      qty: 400,
      origin: 'central',
      dest: 'hubballi',
      modeId: 'rail',
      carrier: 'Kaveri Logistics',
      status: 'Out for Delivery',
      progress: 0.85,
      eta: '25m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-105',
      productType: 'Paper & Office Supplies',
      product: 'A4 Standard Reams',
      cargo: '250 A4 Standard Reams',
      qty: 250,
      origin: 'hubballi',
      dest: 'kalaburagi',
      modeId: 'rail',
      carrier: 'Dunder Fleet Express',
      status: 'Rerouted',
      progress: 0.72,
      eta: '40m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-106',
      productType: 'Paper & Office Supplies',
      product: 'Letter Gloss Reams',
      cargo: '200 Letter Gloss Reams',
      qty: 200,
      origin: 'mangaluru',
      dest: 'central',
      modeId: 'van',
      carrier: 'Malnad Freight Co.',
      status: 'Delivered',
      progress: 1.0,
      eta: 'Arrived',
      lastUpdate: DM.formatTime()
    }
  ].map(enrichInitialShipment);
})(typeof window !== 'undefined' ? window : globalThis);
