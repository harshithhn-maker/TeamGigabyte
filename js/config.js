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

  // Realistic Karnataka highway/rail corridor waypoints [lat, lng] between adjacent branch nodes
  DM.CORRIDOR_WAYPOINTS = {
    'central|mysuru': [
      [12.9716, 77.5946], // Bengaluru WH
      [12.7988, 77.3820], // Bidadi
      [12.7209, 77.2799], // Ramanagara
      [12.6518, 77.2067], // Channapatna
      [12.5842, 77.0439], // Maddur
      [12.5218, 76.8951], // Mandya
      [12.4237, 76.6829], // Srirangapatna
      [12.2958, 76.6394]  // Mysuru
    ],
    'central|mangaluru': [
      [12.9716, 77.5946], // Bengaluru WH
      [13.0996, 77.3936], // Nelamangala
      [13.0258, 77.0256], // Kunigal
      [12.9056, 76.3894], // Channarayapatna
      [13.0072, 76.0962], // Hassan
      [12.9442, 75.7866], // Sakleshpur
      [12.8390, 75.2528], // Uppinangady
      [12.8794, 75.0419], // BC Road
      [12.9141, 74.8560]  // Mangaluru
    ],
    'central|hubballi': [
      [12.9716, 77.5946], // Bengaluru WH
      [13.0996, 77.3936], // Nelamangala
      [13.3392, 77.1140], // Tumakuru
      [13.7412, 76.9041], // Sira
      [13.9438, 76.6161], // Hiriyur
      [14.2251, 76.3980], // Chitradurga
      [14.4644, 75.9218], // Davanagere
      [14.6199, 75.6227], // Ranebennur
      [14.7951, 75.3991], // Haveri
      [15.3647, 75.1240]  // Hubballi
    ],
    'central|kalaburagi': [
      [12.9716, 77.5946], // Bengaluru WH
      [13.2465, 77.7112], // Devanahalli
      [13.4355, 77.7315], // Chikkaballapur
      [13.7848, 77.7953], // Bagepalli
      [14.6819, 77.6006], // Anantapur
      [15.1180, 77.6416], // Gooty
      [15.6281, 77.2750], // Adoni
      [16.2076, 77.3463], // Raichur
      [16.7700, 77.1376], // Yadgir
      [17.1333, 76.9333], // Shahabad
      [17.3297, 76.8343]  // Kalaburagi
    ],
    'mysuru|mangaluru': [
      [12.2958, 76.6394], // Mysuru
      [12.3075, 76.2896], // Hunsur
      [12.4596, 75.9598], // Kushalnagar
      [12.4244, 75.7382], // Madikeri
      [12.5612, 75.3886], // Sullia
      [12.7652, 75.2023], // Puttur
      [12.8794, 75.0419], // BC Road
      [12.9141, 74.8560]  // Mangaluru
    ],
    'mangaluru|hubballi': [
      [12.9141, 74.8560], // Mangaluru
      [13.3409, 74.7421], // Udupi
      [13.6213, 74.6914], // Kundapura
      [13.9985, 74.5446], // Bhatkal
      [14.4285, 74.4189], // Kumta
      [14.6634, 74.3037], // Ankola
      [14.9628, 74.7124], // Yellapur
      [15.1829, 74.9718], // Kalghatgi
      [15.3647, 75.1240]  // Hubballi
    ],
    'hubballi|kalaburagi': [
      [15.3647, 75.1240], // Hubballi
      [15.5579, 75.3578], // Navalgund
      [15.7226, 75.3863], // Nargund
      [16.1691, 75.6615], // Bagalkote
      [16.8302, 75.7100], // Vijayapura
      [16.9154, 76.2356], // Sindagi
      [17.0185, 76.7689], // Jewargi
      [17.3297, 76.8343]  // Kalaburagi
    ],
    'mysuru|hubballi': [
      [12.2958, 76.6394], // Mysuru
      [12.6606, 76.4894], // KR Pet
      [12.9056, 76.3894], // Channarayapatna
      [13.3144, 76.2564], // Arsikere
      [13.7976, 76.2869], // Hosadurga
      [14.2251, 76.3980], // Chitradurga
      [14.4644, 75.9218], // Davanagere
      [14.7951, 75.3991], // Haveri
      [15.3647, 75.1240]  // Hubballi
    ]
  };

  function bearingStringBetween(lat1Deg, lng1Deg, lat2Deg, lng2Deg) {
    const dLng = ((lng2Deg - lng1Deg) * Math.PI) / 180;
    const lat1 = (lat1Deg * Math.PI) / 180;
    const lat2 = (lat2Deg * Math.PI) / 180;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    const deg = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const compass = dirs[Math.round(deg / 45) % 8];
    return `${compass} ${deg}°`;
  }

  DM.getEdgeWaypoints = function getEdgeWaypoints(a, b) {
    const fwd = DM.CORRIDOR_WAYPOINTS[`${a}|${b}`];
    if (fwd) return fwd.map((pt) => [pt[0], pt[1]]);
    const rev = DM.CORRIDOR_WAYPOINTS[`${b}|${a}`];
    if (rev) return [...rev].reverse().map((pt) => [pt[0], pt[1]]);
    const n1 = DM.NETWORK_NODES[a];
    const n2 = DM.NETWORK_NODES[b];
    if (n1 && n2) return [[n1.lat, n1.lng], [n2.lat, n2.lng]];
    return [];
  };

  function resolveRouteHops(originId, destId, alternatePath = null) {
    if (Array.isArray(alternatePath) && alternatePath.length >= 2) return alternatePath;
    if (originId === destId) return [originId];
    const hasDirect = Boolean(
      DM.CORRIDOR_WAYPOINTS[`${originId}|${destId}`] || DM.CORRIDOR_WAYPOINTS[`${destId}|${originId}`]
    );
    if (hasDirect) return [originId, destId];

    const adj = {};
    for (const [u, v] of DM.NETWORK_EDGES) {
      (adj[u] = adj[u] || []).push(v);
      (adj[v] = adj[v] || []).push(u);
    }
    const queue = [[originId]];
    const seen = new Set([originId]);
    while (queue.length > 0) {
      const cur = queue.shift();
      const tail = cur[cur.length - 1];
      if (tail === destId) return cur;
      for (const nxt of adj[tail] || []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          queue.push([...cur, nxt]);
        }
      }
    }
    return [originId, destId];
  }

  DM.getRouteWaypoints = function getRouteWaypoints(originId, destId, alternatePath = null) {
    const hops = resolveRouteHops(originId, destId, alternatePath);
    if (hops.length < 2) {
      const n = DM.NETWORK_NODES[originId];
      return n ? [[n.lat, n.lng]] : [];
    }

    const combined = [];
    for (let i = 0; i < hops.length - 1; i += 1) {
      const seg = DM.getEdgeWaypoints(hops[i], hops[i + 1]);
      for (let j = 0; j < seg.length; j += 1) {
        if (i > 0 && j === 0 && combined.length > 0) continue;
        combined.push(seg[j]);
      }
    }
    return combined;
  };

  DM.splitRouteWaypoints = function splitRouteWaypoints(points, progress = 0) {
    if (!Array.isArray(points) || points.length === 0) {
      return { position: [12.9716, 77.5946], heading: 'N 0°', covered: [], remaining: [] };
    }
    if (points.length === 1) {
      return {
        position: [points[0][0], points[0][1]],
        heading: 'N 0°',
        covered: [[points[0][0], points[0][1]]],
        remaining: [[points[0][0], points[0][1]]]
      };
    }

    const t = Math.max(0, Math.min(1, Number(progress) || 0));
    const segLens = [];
    let totalLen = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const dLat = points[i + 1][0] - points[i][0];
      const dLng = points[i + 1][1] - points[i][1];
      const len = Math.hypot(dLat, dLng);
      segLens.push(len);
      totalLen += len;
    }

    if (totalLen <= 0) {
      const p0 = [points[0][0], points[0][1]];
      return { position: p0, heading: 'N 0°', covered: [p0], remaining: [p0] };
    }

    const targetDist = totalLen * t;
    let acc = 0;
    for (let i = 0; i < segLens.length; i += 1) {
      const len = segLens[i];
      if (acc + len >= targetDist || i === segLens.length - 1) {
        const localT = len > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / len)) : 0;
        const pA = points[i];
        const pB = points[i + 1];
        const pos = [
          Number((pA[0] + (pB[0] - pA[0]) * localT).toFixed(4)),
          Number((pA[1] + (pB[1] - pA[1]) * localT).toFixed(4))
        ];
        const covered = points.slice(0, i + 1).map((p) => [p[0], p[1]]);
        covered.push(pos);
        const remaining = [pos, ...points.slice(i + 1).map((p) => [p[0], p[1]])];
        return {
          position: pos,
          heading: bearingStringBetween(pA[0], pA[1], pB[0], pB[1]),
          covered,
          remaining
        };
      }
      acc += len;
    }
    const last = [points[points.length - 1][0], points[points.length - 1][1]];
    return { position: last, heading: 'N 0°', covered: points, remaining: [last] };
  };

  DM.projectEdgePointsToSvg = function projectEdgePointsToSvg(a, b, nodes = DM.NETWORK_NODES) {
    const n1 = nodes[a];
    const n2 = nodes[b];
    if (!n1 || !n2) return [];
    const geoPts = DM.getEdgeWaypoints(a, b);
    if (geoPts.length <= 2) return [[n1.x, n1.y], [n2.x, n2.y]];

    const gx1 = n1.lng;
    const gy1 = n1.lat;
    const gx2 = n2.lng;
    const gy2 = n2.lat;
    const gdx = gx2 - gx1;
    const gdy = gy2 - gy1;
    const gLenSq = gdx * gdx + gdy * gdy;
    if (gLenSq <= 0) return [[n1.x, n1.y], [n2.x, n2.y]];

    const sdx = n2.x - n1.x;
    const sdy = n2.y - n1.y;
    return geoPts.map((pt, idx) => {
      if (idx === 0) return [n1.x, n1.y];
      if (idx === geoPts.length - 1) return [n2.x, n2.y];
      const wx = pt[1] - gx1;
      const wy = pt[0] - gy1;
      const u = (wx * gdx + wy * gdy) / gLenSq;
      const v = (gdx * wy - gdy * wx) / gLenSq;
      return [
        Number((n1.x + u * sdx + v * sdy).toFixed(1)),
        Number((n1.y + u * sdy - v * sdx).toFixed(1))
      ];
    });
  };

  DM.getRouteSvgPoints = function getRouteSvgPoints(originId, destId, alternatePath = null, nodes = DM.NETWORK_NODES) {
    const hops = resolveRouteHops(originId, destId, alternatePath);
    if (hops.length < 2) {
      const n = nodes[originId];
      return n ? [[n.x, n.y]] : [];
    }
    const pts = [];
    for (let i = 0; i < hops.length - 1; i += 1) {
      const seg = DM.projectEdgePointsToSvg(hops[i], hops[i + 1], nodes);
      for (let j = 0; j < seg.length; j += 1) {
        if (i > 0 && j === 0 && pts.length > 0) continue;
        pts.push(seg[j]);
      }
    }
    return pts;
  };

  DM.computeGeoPosition = function computeGeoPosition(originId, destId, progress, alternatePath = null) {
    const waypoints = DM.getRouteWaypoints(originId, destId, alternatePath);
    if (!waypoints.length) return { lat: 12.9716, lng: 77.5946 };
    const split = DM.splitRouteWaypoints(waypoints, progress);
    return { lat: split.position[0], lng: split.position[1] };
  };

  DM.computeHeading = function computeHeading(originId, destId, progress = 0, alternatePath = null) {
    const waypoints = DM.getRouteWaypoints(originId, destId, alternatePath);
    if (waypoints.length >= 2) {
      return DM.splitRouteWaypoints(waypoints, progress).heading;
    }
    const n1 = DM.NETWORK_NODES[originId];
    const n2 = DM.NETWORK_NODES[destId];
    if (!n1 || !n2) return 'N 0°';
    return bearingStringBetween(n1.lat, n1.lng, n2.lat, n2.lng);
  };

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
      let poolOpt = null;
      if (bestPool) {
        // Pooling rides on bestPool.mode and splits trip emissions (~55% marginal share)
        const poolBaseCo2 = DM.computeCo2Kg(reqQty, distanceKm, bestPool.mode.modeId, prod.weightKgPerReam);
        const pooledCo2 = Number((poolBaseCo2 * 0.55).toFixed(2));
        const poolSaved = Number((co2Kg - pooledCo2).toFixed(2));
        if (poolSaved > 0) {
          const poolLabel = `Pool with ${bestPool.shipment.id} (${bestPool.mode.label} · ${bestPool.freeReams} reams free)`;
          poolOpt = {
            kind: 'pool',
            altCo2Kg: pooledCo2,
            penaltyKg: poolSaved,
            savedKg: poolSaved,
            targetLabel: poolLabel,
            greenerLabel: poolLabel,
            poolShipmentId: bestPool.shipment.id,
            greenerModeId: bestPool.mode.modeId
          };
        }
      }

      let modeOpt = null;
      const bestMode = greenerRailOrBest || nextGreenerMode;
      if (bestMode) {
        const greenerCo2 = DM.computeCo2Kg(reqQty, distanceKm, bestMode.modeId, prod.weightKgPerReam);
        const modeSaved = Number((co2Kg - greenerCo2).toFixed(2));
        if (modeSaved > 0) {
          const nextModeSaved = nextGreenerMode
            ? Number((co2Kg - DM.computeCo2Kg(reqQty, distanceKm, nextGreenerMode.modeId, prod.weightKgPerReam)).toFixed(2))
            : modeSaved;
          modeOpt = {
            kind: 'mode',
            altCo2Kg: greenerCo2,
            penaltyKg: modeSaved,
            savedKg: modeSaved,
            nextModeSavedKg: nextModeSaved,
            bestSavedKg: modeSaved,
            targetLabel: bestMode.label,
            greenerLabel: bestMode.label,
            greenerModeId: bestMode.modeId
          };
        }
      }

      if (poolOpt && modeOpt) {
        carbonAlert = (modeOpt.savedKg > poolOpt.savedKg) ? modeOpt : poolOpt;
      } else {
        carbonAlert = poolOpt || modeOpt;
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
    const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress, s.alternatePath);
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

  DM.parseShipmentDelayHours = function parseShipmentDelayHours(shipment, todayStr = new Date().toISOString().slice(0, 10)) {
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
    // Also handle simTick "45m (delayed)" or expectedDelivery overdue date
    if (shipment.status === 'Missing Anomaly') {
      if (shipment.expectedDelivery && shipment.expectedDelivery < todayStr) {
        const diffMs = Date.parse(todayStr) - Date.parse(shipment.expectedDelivery);
        const daysLate = Number.isFinite(diffMs) ? Math.max(1, Math.round(diffMs / 86400000)) : 1;
        return Number(Math.min(48, daysLate * 24).toFixed(2));
      }
      return 2.0; // Default telemetry blackout stall delay (hrs)
    }
    if (shipment.expectedDelivery && shipment.expectedDelivery < todayStr && shipment.status !== 'Delivered') {
      const diffMs = Date.parse(todayStr) - Date.parse(shipment.expectedDelivery);
      const daysLate = Number.isFinite(diffMs) ? Math.max(1, Math.round(diffMs / 86400000)) : 1;
      return Number(Math.min(48, daysLate * 24).toFixed(2));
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
      let activeCount = 0;
      let totalDelayHrs = 0;

      for (const s of rows) {
        const isOverdue = Boolean(
          s.status !== 'Delivered' && s.expectedDelivery && s.expectedDelivery < todayStr
        );
        if (s.status === 'Missing Anomaly') {
          missingAnomalyCount += 1;
          totalDelayHrs += DM.parseShipmentDelayHours(s, todayStr) || 2.0;
        } else if (s.status === 'Delayed' || isOverdue) {
          delayedCount += 1;
          totalDelayHrs += DM.parseShipmentDelayHours(s, todayStr) || 0.75;
        } else if (s.status === 'Delivered') {
          deliveredOnTime += 1;
        } else {
          // Active in-transit / dispatched / out-for-delivery / rerouted shipments
          activeCount += 1;
        }
      }

      const completedShipments = deliveredOnTime + delayedCount + missingAnomalyCount;
      const onTimeRatePct =
        completedShipments > 0
          ? Number(((deliveredOnTime / completedShipments) * 100).toFixed(1))
          : null;
      const avgDelayHrs =
        completedShipments > 0 && totalDelayHrs > 0
          ? Number((totalDelayHrs / completedShipments).toFixed(2))
          : 0;

      let reliabilityScore = 60; // Neutral Watchlist baseline when carrier has zero shipments
      if (totalShipments > 0) {
        const delayPenalty = Math.min(20, avgDelayHrs * 2 + delayedCount * 6);
        const missingPenalty = missingAnomalyCount * 30;
        if (completedShipments > 0) {
          const onTimeRatio = deliveredOnTime / completedShipments;
          const base = onTimeRatio * 70;
          const trackBonus = Math.min(
            30,
            deliveredOnTime * 15 + Math.min(10, activeCount * 5)
          );
          reliabilityScore = Math.max(
            0,
            Math.min(100, Math.round(base + trackBonus - delayPenalty - missingPenalty))
          );
        } else {
          // Active-only carrier with no completed deliveries yet: neutral 50 + active track bonus (capped < 85)
          const activeBonus = Math.min(24, 10 + activeCount * 6);
          reliabilityScore = Math.max(0, Math.min(84, Math.round(50 + activeBonus)));
        }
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
        completedShipments,
        deliveredOnTime,
        delayedCount,
        missingAnomalyCount,
        activeCount,
        onTimeRatePct,
        avgDelayHrs,
        reliabilityScore,
        trustTier
      });
    }

    list.sort(
      (a, b) =>
        b.reliabilityScore - a.reliabilityScore ||
        b.deliveredOnTime - a.deliveredOnTime ||
        a.name.localeCompare(b.name)
    );
    return list;
  };

  DM.pickRecommendedBackupVendor = function pickRecommendedBackupVendor(suppliers = []) {
    const list = Array.isArray(suppliers) ? suppliers : [];
    const nonCritical = list.filter((s) => s.trustTier !== 'Critical Risk');
    const pool = nonCritical.length > 0 ? nonCritical : list;
    if (!pool.length) return null;
    return [...pool].sort((a, b) => {
      const aHasHistory = Number(a.deliveredOnTime || 0) > 0 ? 1 : 0;
      const bHasHistory = Number(b.deliveredOnTime || 0) > 0 ? 1 : 0;
      if (bHasHistory !== aHasHistory) return bHasHistory - aHasHistory;
      if (b.reliabilityScore !== a.reliabilityScore) return b.reliabilityScore - a.reliabilityScore;
      const compDiff = Number(b.completedShipments || b.deliveredOnTime || 0) - Number(a.completedShipments || a.deliveredOnTime || 0);
      if (compDiff !== 0) return compDiff;
      const rateDiff = Number(b.onTimeRatePct ?? -1) - Number(a.onTimeRatePct ?? -1);
      if (rateDiff !== 0) return rateDiff;
      return String(a.name).localeCompare(String(b.name));
    })[0];
  };

  DM.DEFAULT_POLICIES = {
    priority: 'carbon', // 'speed' | 'cost' | 'carbon'
    maxBudgetPerTransfer: 15000,
    carbonCapKg: 120,
    autoFlagHeartbeat: true,
    preferPooling: true,
    criticalVendorGuardrail: true,
    autoSimulateUsage: false,
    delayedPenaltyMultiplier: 3.0,
    missingPenaltyMultiplier: 4.5,
    alertCooldownMs: 45000,
    lowCapacityThresholdPct: 35
  };

  DM.normalizePolicies = function normalizePolicies(raw = {}) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const validPriorities = ['speed', 'cost', 'carbon'];
    return {
      priority: validPriorities.includes(p.priority) ? p.priority : 'carbon',
      maxBudgetPerTransfer: Math.max(500, Number(p.maxBudgetPerTransfer ?? p.max_budget_per_transfer ?? DM.DEFAULT_POLICIES.maxBudgetPerTransfer) || 15000),
      carbonCapKg: Math.max(5, Number(p.carbonCapKg ?? p.carbon_cap_kg ?? DM.DEFAULT_POLICIES.carbonCapKg) || 120),
      autoFlagHeartbeat: Boolean(p.autoFlagHeartbeat ?? p.auto_flag_heartbeat ?? true),
      preferPooling: Boolean(p.preferPooling ?? p.prefer_pooling ?? true),
      criticalVendorGuardrail: Boolean(p.criticalVendorGuardrail ?? p.critical_vendor_guardrail ?? true),
      autoSimulateUsage: Boolean(p.autoSimulateUsage ?? p.auto_simulate_usage ?? false),
      delayedPenaltyMultiplier: Number(p.delayedPenaltyMultiplier ?? p.delayed_corridor_penalty_multiplier ?? 3.0),
      missingPenaltyMultiplier: Number(p.missingPenaltyMultiplier ?? p.missing_corridor_penalty_multiplier ?? 4.5),
      alertCooldownMs: Number(p.alertCooldownMs ?? p.alert_cooldown_ms ?? 45000),
      lowCapacityThresholdPct: Number(p.lowCapacityThresholdPct ?? p.low_capacity_threshold_pct ?? 35)
    };
  };

  // Single Source of Truth for Restock Action Needed & CP4 Alert Counts
  DM.isRestockActionNeeded = function isRestockActionNeeded(item) {
    if (!item) return false;
    return Boolean(item.speedUpShipmentId) || Number(item.suggestedOrderQty || 0) > 0;
  };

  DM.getActionNeededRestockItems = function getActionNeededRestockItems(restockItems = []) {
    return (restockItems || []).filter((r) => DM.isRestockActionNeeded(r));
  };

  DM.computeInventoryAlerts = function computeInventoryAlerts(state = {}, rawPolicies = {}) {
    const policies = DM.normalizePolicies(rawPolicies);
    const nodes = state.nodes || DM.NETWORK_NODES;
    const restockItems = Array.isArray(state.restockItems) ? state.restockItems : [];
    const alerts = [];

    for (const r of DM.getActionNeededRestockItems(restockItems)) {
      const node = nodes[r.branchId] || { name: r.branchId, short: r.branchId, stock: 0, capacity: 1500 };
      const capPct = Math.round((Number(node.stock || 0) / Math.max(1, Number(node.capacity || 1))) * 100);
      const isUrgentSpeedUp = Boolean(r.speedUpShipmentId);
      const qtyNeeded = isUrgentSpeedUp
        ? Math.max(50, Math.ceil(Number(r.avgDailyUsage || 10) * Number(r.deliveryDays || 2)))
        : Math.max(1, Number(r.suggestedOrderQty || 0));

      const sourceChoice = DM.pickBestSurplusOrigin(
        r.branchId,
        r.skuId || DM.resolveSku(r.product, r.productType),
        r.product,
        qtyNeeded,
        state,
        policies
      );

      alerts.push({
        alertKey: `${r.branchId}::${r.skuId || r.product}`,
        kind: isUrgentSpeedUp ? 'runout_speedup' : 'reorder_shortfall',
        severity: r.daysUntilRunout !== null && r.daysUntilRunout <= r.deliveryDays ? 'critical' : 'warning',
        branchId: r.branchId,
        branchName: node.name,
        skuId: r.skuId || DM.resolveSku(r.product, r.productType),
        productType: r.productType,
        product: r.product,
        stockOnHand: Number(r.stockOnHand || 0),
        daysUntilRunout: r.daysUntilRunout,
        deliveryDays: Number(r.deliveryDays || 2),
        safetyDays: Number(r.safetyDays || 2),
        incomingQty: Number(r.incomingQty || 0),
        branchCapacityPct: capPct,
        lowCapacityBranch: capPct < policies.lowCapacityThresholdPct,
        speedUpShipmentId: r.speedUpShipmentId || null,
        qtyRecommended: qtyNeeded,
        rebalancePlan: sourceChoice
      });
    }

    return alerts;
  };

  DM.getEdgeCorridorStatus = function getEdgeCorridorStatus(a, b, shipments = [], nodes = {}, policies = {}) {
    const p = DM.normalizePolicies(policies);
    const nA = nodes[a] || DM.NETWORK_NODES[a];
    const nB = nodes[b] || DM.NETWORK_NODES[b];
    if (!nA || !nB || nA.status === 'Offline' || nB.status === 'Offline') {
      return { offline: true, penaltyMultiplier: Infinity, reason: 'Offline node' };
    }
    const matches = (shipments || []).filter(
      (s) =>
        s.status !== 'Delivered' &&
        ((s.origin === a && s.dest === b) || (s.origin === b && s.dest === a))
    );
    const hasMissing = matches.some((s) => s.status === 'Missing Anomaly');
    const hasDelayed = matches.some((s) => s.status === 'Delayed');
    if (hasMissing) {
      return { offline: false, penaltyMultiplier: p.missingPenaltyMultiplier, reason: 'Missing Anomaly corridor' };
    }
    if (hasDelayed) {
      return { offline: false, penaltyMultiplier: p.delayedPenaltyMultiplier, reason: 'Delayed corridor' };
    }
    return { offline: false, penaltyMultiplier: 1.0, reason: 'Clear' };
  };

  DM.findShortestGraphPath = function findShortestGraphPath(
    originId,
    destId,
    modeId,
    qtyReams,
    state = {},
    rawPolicies = {}
  ) {
    const policies = DM.normalizePolicies(rawPolicies);
    const nodes = state.nodes || DM.NETWORK_NODES;
    const edges = state.edges || DM.NETWORK_EDGES;
    const shipments = state.shipments || [];
    const modes = state.transportModes || DM.TRANSPORT_MODES;
    const mode = modes[modeId] || DM.TRANSPORT_MODES.medium_truck;
    const reqQty = Math.max(1, Number(qtyReams || 100));

    if (!nodes[originId] || !nodes[destId] || originId === destId) return null;

    // Build adjacency list over NETWORK_EDGES
    const adj = {};
    Object.keys(nodes).forEach((id) => {
      adj[id] = [];
    });
    for (const [u, v] of edges) {
      const corridor = DM.getEdgeCorridorStatus(u, v, shipments, nodes, policies);
      if (corridor.offline) continue;
      const distKm = DM.computeDistanceKm(u, v);
      const rawCo2 = DM.computeCo2Kg(reqQty, distKm, mode.modeId, 2.5);
      const rawCost = Number((distKm * mode.costPerKm).toFixed(2));
      const rawEtaMins = Math.max(1, Math.round((distKm / mode.speedKmh) * 60));

      let baseMetric = rawCo2;
      if (policies.priority === 'speed') baseMetric = rawEtaMins;
      else if (policies.priority === 'cost') baseMetric = rawCost;

      const weightedCost = baseMetric * corridor.penaltyMultiplier;
      const edgeMeta = {
        distKm,
        co2Kg: rawCo2,
        costInr: rawCost,
        etaMins: rawEtaMins,
        penaltyMultiplier: corridor.penaltyMultiplier,
        reason: corridor.reason,
        weight: weightedCost
      };
      if (adj[u]) adj[u].push({ to: v, ...edgeMeta });
      if (adj[v]) adj[v].push({ to: u, ...edgeMeta });
    }

    // Dijkstra shortest path
    const dist = {};
    const prev = {};
    const prevEdge = {};
    const visited = new Set();
    Object.keys(nodes).forEach((id) => {
      dist[id] = Infinity;
    });
    dist[originId] = 0;

    while (true) {
      let current = null;
      let best = Infinity;
      for (const id of Object.keys(nodes)) {
        if (!visited.has(id) && dist[id] < best) {
          best = dist[id];
          current = id;
        }
      }
      if (!current || current === destId) break;
      visited.add(current);
      for (const edge of adj[current] || []) {
        if (visited.has(edge.to)) continue;
        const alt = dist[current] + edge.weight;
        if (alt < dist[edge.to]) {
          dist[edge.to] = alt;
          prev[edge.to] = current;
          prevEdge[edge.to] = edge;
        }
      }
    }

    if (dist[destId] === Infinity) return null;

    const path = [];
    const hops = [];
    let cursor = destId;
    while (cursor) {
      path.unshift(cursor);
      if (prevEdge[cursor]) hops.unshift({ from: prev[cursor], to: cursor, ...prevEdge[cursor] });
      cursor = prev[cursor];
    }

    const totalDistKm = hops.reduce((s, h) => s + h.distKm, 0);
    const totalCostInr = Number(hops.reduce((s, h) => s + h.costInr, 0).toFixed(2));
    const totalCo2Kg = Number(hops.reduce((s, h) => s + h.co2Kg, 0).toFixed(2));
    const totalEtaMins = hops.reduce((s, h) => s + h.etaMins, 0);
    const weightedScore = Number(dist[destId].toFixed(2));

    return {
      path,
      pathLabels: path.map((id) => nodes[id]?.short || id),
      hops,
      modeId: mode.modeId,
      modeLabel: mode.label,
      distanceKm: totalDistKm,
      costInr: totalCostInr,
      co2Kg: totalCo2Kg,
      etaMins: totalEtaMins,
      weightedScore,
      budgetExceeded: totalCostInr > policies.maxBudgetPerTransfer,
      carbonCapExceeded: totalCo2Kg > policies.carbonCapKg
    };
  };

  DM.optimizeRoute = function optimizeRoute(
    originId,
    destId,
    qtyReams,
    state = {},
    rawPolicies = {},
    currentShipment = null
  ) {
    const policies = DM.normalizePolicies(rawPolicies);
    const modes = state.transportModes || DM.TRANSPORT_MODES;
    const shipments = state.shipments || [];
    const nodes = state.nodes || DM.NETWORK_NODES;
    const reqQty = Math.max(1, Number(qtyReams || 100));

    const eligibleModes = Object.values(modes).filter((m) => m.capacityReams >= reqQty);
    const modePool = eligibleModes.length > 0 ? eligibleModes : [DM.TRANSPORT_MODES.heavy_truck];

    const poolCandidates = policies.preferPooling
      ? DM.findPoolCandidates(originId, destId, reqQty, shipments)
      : [];
    const bestPool = poolCandidates[0] || null;

    const candidates = modePool
      .map((m) => DM.findShortestGraphPath(originId, destId, m.modeId, reqQty, state, policies))
      .filter(Boolean);

    if (candidates.length === 0) return null;

    // Prefer candidates satisfying both maxBudgetPerTransfer and carbonCapKg
    const compliant = candidates.filter((c) => !c.budgetExceeded && !c.carbonCapExceeded);
    const poolOfChoices = compliant.length > 0 ? compliant : candidates;
    poolOfChoices.sort((a, b) => a.weightedScore - b.weightedScore);
    const best = poolOfChoices[0];

    // Baseline comparison (direct corridor on current shipment mode or Medium Rigid Truck)
    const baselineModeId = currentShipment && modes[currentShipment.modeId] ? currentShipment.modeId : 'medium_truck';
    const baselineMode = modes[baselineModeId] || DM.TRANSPORT_MODES.medium_truck;
    const directDistKm = DM.computeDistanceKm(originId, destId);
    const directCorridor = DM.getEdgeCorridorStatus(originId, destId, shipments, nodes, policies);
    const baselineCo2Kg = DM.computeCo2Kg(reqQty, directDistKm, baselineMode.modeId, 2.5);
    const baselineCostInr = Number((directDistKm * baselineMode.costPerKm).toFixed(2));
    const baselineEtaMins = Math.round(
      ((directDistKm / baselineMode.speedKmh) * 60) *
        (directCorridor.offline ? 1 : Math.min(2.0, directCorridor.penaltyMultiplier))
    );

    const pooledCo2Kg = bestPool ? Number((best.co2Kg * 0.55).toFixed(2)) : best.co2Kg;
    const deltaCo2Kg = Number((baselineCo2Kg - (bestPool ? pooledCo2Kg : best.co2Kg)).toFixed(2));
    const deltaEtaMins = baselineEtaMins - best.etaMins;

    return {
      ...best,
      pooledWithId: bestPool ? bestPool.shipment.id : null,
      pooledFreeReams: bestPool ? bestPool.freeReams : 0,
      effectiveCo2Kg: pooledCo2Kg,
      baselineCo2Kg,
      baselineCostInr,
      baselineEtaMins,
      deltaCo2Kg,
      deltaEtaMins,
      corridorReason: directCorridor.reason
    };
  };

  DM.pickBestSurplusOrigin = function pickBestSurplusOrigin(
    destId,
    skuId,
    productName,
    qtyNeeded,
    state = {},
    rawPolicies = {}
  ) {
    const policies = DM.normalizePolicies(rawPolicies);
    const nodes = state.nodes || DM.NETWORK_NODES;
    const restockItems = Array.isArray(state.restockItems) ? state.restockItems : [];
    const reqQty = Math.max(1, Number(qtyNeeded || 50));

    const candidates = [];
    for (const branchId of Object.keys(nodes)) {
      if (branchId === destId) continue;
      const node = nodes[branchId];
      if (!node || node.status === 'Offline') continue;

      const invRow = restockItems.find(
        (r) =>
          r.branchId === branchId &&
          (r.skuId === skuId || String(r.product || '').toLowerCase() === String(productName || '').toLowerCase())
      );

      let safetyBuffer = 0;
      let surplus = 0;
      if (invRow) {
        safetyBuffer = Math.ceil(
          Number(invRow.avgDailyUsage || 0) * (Number(invRow.deliveryDays || 2) + Number(invRow.safetyDays || 2))
        );
        surplus = Math.max(0, Number(invRow.stockOnHand || 0) - safetyBuffer);
      } else {
        // Branch reserve above 35% low-stock floor if SKU row is untracked at hub
        safetyBuffer = Math.round(Number(node.capacity || 1500) * 0.35);
        surplus = Math.max(0, Number(node.stock || 0) - safetyBuffer);
      }

      if (surplus < reqQty) continue;

      const route = DM.optimizeRoute(branchId, destId, reqQty, state, policies, null);
      if (!route) continue;
      candidates.push({
        originId: branchId,
        originName: node.name,
        surplusReams: surplus,
        safetyBuffer,
        route
      });
    }

    candidates.sort((a, b) => a.route.weightedScore - b.route.weightedScore || b.surplusReams - a.surplusReams);
    return candidates[0] || null;
  };

  DM.MEMO_IGNORE_REASON =
    'Not an actionable supply chain memo. Try mentioning a shipment (DM-101), branch (Mysuru), supplier, or restock/reroute instruction.';

  DM.validateMemoInput = function validateMemoInput(memoText, state = {}) {
    const memo = String(memoText || '').trim();
    const lower = memo.toLowerCase();
    if (!memo || memo.length < 5) {
      return { valid: false, reason: DM.MEMO_IGNORE_REASON };
    }
    if (!/[a-zA-Z]{2,}/.test(memo)) {
      return { valid: false, reason: DM.MEMO_IGNORE_REASON };
    }
    // Reject obvious repeated-character spam like "aaaaaa" or "xxxxxx"
    if (/(.)\1{4,}/.test(lower.replace(/\s+/g, ''))) {
      return { valid: false, reason: DM.MEMO_IGNORE_REASON };
    }

    const nodes = state.nodes || DM.NETWORK_NODES;
    const suppliers = Array.isArray(state.suppliers) ? state.suppliers : [];
    const hasShipmentId = /\bDM-\d+\b/i.test(memo);
    const branchAliases = ['central', 'bengaluru', 'bangalore', 'blr-wh', 'mysuru', 'mysore', 'hubballi', 'hubli', 'mangaluru', 'mangalore', 'kalaburagi', 'gulbarga'];
    const hasBranch =
      branchAliases.some((alias) => new RegExp(`\\b${alias}\\b`, 'i').test(lower)) ||
      Object.keys(nodes).some((b) => {
        const firstWord = String(nodes[b].name || '').toLowerCase().split(/\s+/)[0];
        return new RegExp(`\\b${b}\\b`, 'i').test(lower) || (firstWord.length >= 4 && new RegExp(`\\b${firstWord}\\b`, 'i').test(lower));
      });
    const hasSupplier =
      /\b(dunder|deccan|malnad|kaveri|supplier|suppliers|carrier|carriers|vendor|vendors|haulers|logistics|fleet)\b/i.test(lower) ||
      suppliers.some((s) => s.name && lower.includes(String(s.name).toLowerCase()));
    const hasKeyword =
      /\b(shipment|shipments|reroute|route|routes|routing|delay|delayed|delays|missing|anomaly|deliver|delivery|delivered|stock|restock|rebalance|shortage|inventory|runout|run-out|safety|buffer|carbon|co2|sdg|cost|budget|speed|urgent|emergency|fastest|expedite|policy|policies|priority|prioritize|corridor|pool|pooling|rail|truck|freight|van|air|warehouse|branch|branches|ream|reams|cargo|eta|dispatch|transfer)\b/i.test(lower);

    if (!hasShipmentId && !hasBranch && !hasSupplier && !hasKeyword) {
      return { valid: false, reason: DM.MEMO_IGNORE_REASON };
    }
    return { valid: true, reason: null, hasShipmentId, hasBranch, hasSupplier, hasKeyword };
  };

  DM.interpretMemoOffline = function interpretMemoOffline(memoText, state = {}) {
    const memo = String(memoText || '').trim();
    const lower = memo.toLowerCase();
    const policies = DM.normalizePolicies(state.policies || DM.DEFAULT_POLICIES);
    const shipments = Array.isArray(state.shipments) ? state.shipments : [];
    const alerts = DM.computeInventoryAlerts(state, policies);
    const nodes = state.nodes || DM.NETWORK_NODES;
    const suppliers = Array.isArray(state.suppliers) ? state.suppliers : [];
    const trace = [`Parsed memo: "${memo || '(empty check)'}"`, `Policy priority=${policies.priority}, maxBudget=₹${policies.maxBudgetPerTransfer}, carbonCap=${policies.carbonCapKg}kg`];

    const validation = DM.validateMemoInput(memo, state);
    if (!validation.valid) {
      trace.push('Rejected by supply-chain relevance guardrail.');
      return {
        status: 'ignored',
        provider: 'Ignored',
        matchedRule: 'relevance_guardrail',
        reason: validation.reason,
        thought: 'Input did not match a recognized supply-chain entity or operational instruction.',
        action_taken: 'None (ignored — no state changed).',
        affected_branches: [],
        sdg_delta: {},
        execution: { type: 'none' },
        trace
      };
    }

    // Detect explicit priority change in memo
    if (/(fastest|urgent|emergency|speed)/i.test(lower) && /\b(policy|mode|priorit\w*|route|shipment|deliver\w*|network|branch)\b/i.test(lower)) {
      trace.push('Detected policy override intent -> priority=speed');
      return {
        status: 'executed',
        provider: 'Fallback (Rule-based)',
        matchedRule: 'policy_priority_speed',
        thought: `Operator memo requests urgent speed prioritization; switching policy priority from "${policies.priority}" to "speed" across NETWORK_EDGES optimization.`,
        action_taken: 'Updated operational policy priority to "speed" and recomputed restock/route plans.',
        affected_branches: Object.keys(nodes),
        sdg_delta: { sdg9: '+6% SLA responsiveness', sdg12: '0 reams', sdg13: '0 kg CO₂' },
        execution: { type: 'policy', patch: { priority: 'speed' } },
        trace
      };
    }
    if (/(cheapest|budget|cost)/i.test(lower) && /\b(policy|cap|priorit\w*|route|shipment|transport|transfer|reduce|optimi[sz]e)\b/i.test(lower)) {
      trace.push('Detected cost optimization intent -> priority=cost');
      return {
        status: 'executed',
        provider: 'Fallback (Rule-based)',
        matchedRule: 'policy_priority_cost',
        thought: 'Operator memo prioritizes transport cost reduction under budget cap.',
        action_taken: 'Updated operational policy priority to "cost" and refreshed optimal paths.',
        affected_branches: Object.keys(nodes),
        sdg_delta: { sdg9: 'SLA preserved', sdg12: '0 reams', sdg13: '+4 kg CO₂' },
        execution: { type: 'policy', patch: { priority: 'cost' } },
        trace
      };
    }
    if (/(carbon|co2|green|rail)/i.test(lower) && /\b(policy|cap|priorit\w*|route|shipment|mode|save|reduce|switch|optimi[sz]e)\b/i.test(lower)) {
      trace.push('Detected carbon optimization intent -> priority=carbon');
      return {
        status: 'executed',
        provider: 'Fallback (Rule-based)',
        matchedRule: 'policy_priority_carbon',
        thought: 'Operator memo prioritizes carbon minimization under SDG 13 targets.',
        action_taken: 'Updated operational policy priority to "carbon" and prioritized rail/pooled routes.',
        affected_branches: Object.keys(nodes),
        sdg_delta: { sdg9: 'SLA preserved', sdg12: '0 reams', sdg13: '-12 kg CO₂' },
        execution: { type: 'policy', patch: { priority: 'carbon' } },
        trace
      };
    }

    // Check explicit Shipment ID mention (e.g. DM-102, DM-103)
    const idMatch = memo.match(/\b(DM-\d+)\b/i);
    if (idMatch) {
      const target = shipments.find((s) => s.id.toUpperCase() === idMatch[1].toUpperCase());
      if (target && target.status !== 'Delivered') {
        const routePlan = DM.optimizeRoute(target.origin, target.dest, target.qty, state, policies, target);
        if (routePlan) {
          trace.push(`Computed optimal NETWORK_EDGES path for ${target.id}: ${routePlan.pathLabels.join(' -> ')}`);
          return {
            status: 'executed',
            provider: 'Fallback (Rule-based)',
            matchedRule: `shipment_route_optimize (${target.id})`,
            thought: `Targeted shipment ${target.id} (${target.status}) has a clearer multi-modal path ${routePlan.pathLabels.join(' → ')} via ${routePlan.modeLabel} saving ${routePlan.deltaCo2Kg} kg CO₂.`,
            action_taken: `Applied optimized route ${routePlan.pathLabels.join(' → ')} on ${target.id} (${routePlan.modeLabel}).`,
            affected_branches: routePlan.path,
            sdg_delta: {
              sdg9: '+5% corridor resilience',
              sdg12: '0 excess',
              sdg13: `${routePlan.deltaCo2Kg >= 0 ? '+' : ''}${routePlan.deltaCo2Kg} kg CO₂`
            },
            execution: { type: 'apply_route', shipmentId: target.id, routePlan },
            trace
          };
        }
      }
      if (target) {
        trace.push(`Shipment ${target.id} is already Delivered.`);
        return {
          status: 'executed',
          provider: 'Fallback (Rule-based)',
          matchedRule: `shipment_delivered_verify (${target.id})`,
          thought: `Shipment ${target.id} is already marked Delivered at ${nodes[target.dest]?.name || target.dest}.`,
          action_taken: `Verified ${target.id} delivery completion; no reroute required.`,
          affected_branches: [target.dest],
          sdg_delta: { sdg9: '0% change', sdg12: '0 reams', sdg13: '0 kg CO₂' },
          execution: { type: 'none' },
          trace
        };
      }
    }

    // Check named destination branch needing restock/rebalance or reroute
    const branchIds = Object.keys(nodes);
    const mentionedBranch = branchIds.find(
      (b) => lower.includes(b.toLowerCase()) || lower.includes(String(nodes[b].name || '').toLowerCase().split(' ')[0])
    );

    const hasRestockIntent =
      /\b(restock|rebalance|low stock|shortage|inventory|runout|run-out)\b/i.test(lower) ||
      (/\b(supply|send|dispatch|transfer)\b/i.test(lower) && (Boolean(mentionedBranch) || /\b(stock|reams|branch|warehouse|alert)\b/i.test(lower)));

    if (hasRestockIntent) {
      const chosenAlert =
        (mentionedBranch ? alerts.find((a) => a.branchId === mentionedBranch) : null) ||
        alerts[0];
      if (chosenAlert && chosenAlert.rebalancePlan) {
        const plan = chosenAlert.rebalancePlan;
        trace.push(`Selected surplus origin ${plan.originName} (surplus=${plan.surplusReams}) -> ${chosenAlert.branchName}`);
        return {
          status: 'executed',
          provider: 'Fallback (Rule-based)',
          matchedRule: `inventory_rebalance (${chosenAlert.branchId})`,
          thought: `${chosenAlert.branchName} faces run-out on ${chosenAlert.product} (${chosenAlert.daysUntilRunout ?? 0}d left). ${plan.originName} holds ${plan.surplusReams} reams above its own safety buffer.`,
          action_taken: `Dispatched ${chosenAlert.qtyRecommended} ${chosenAlert.product} from ${plan.originName} to ${chosenAlert.branchName} via ${plan.route.pathLabels.join(' → ')} (${plan.route.modeLabel}).`,
          affected_branches: [plan.originId, chosenAlert.branchId],
          sdg_delta: {
            sdg9: '+8% stockout prevention',
            sdg12: `+${chosenAlert.qtyRecommended} reams balanced`,
            sdg13: `${plan.route.deltaCo2Kg >= 0 ? '+' : ''}${plan.route.deltaCo2Kg} kg CO₂`
          },
          execution: {
            type: 'rebalance',
            origin: plan.originId,
            dest: chosenAlert.branchId,
            qty: chosenAlert.qtyRecommended,
            skuId: chosenAlert.skuId,
            productType: chosenAlert.productType,
            product: chosenAlert.product,
            modeId: plan.route.modeId,
            alternatePath: plan.route.path
          },
          trace
        };
      }
    }

    const mentionedSupplier = suppliers.find((s) => s.name && lower.includes(String(s.name).toLowerCase())) ||
      suppliers.find((s) => /\b(dunder|deccan|malnad|kaveri)\b/i.test(lower) && s.name.toLowerCase().includes(lower.match(/\b(dunder|deccan|malnad|kaveri)\b/i)[1].toLowerCase()));

    const hasRerouteOrDelayIntent =
      /\b(reroute|route|delay|delayed|missing|anomaly|corridor|expedite)\b/i.test(lower) ||
      Boolean(mentionedSupplier) ||
      Boolean(mentionedBranch);

    // Check delayed / missing / Critical Risk supplier reroute ONLY when memo expresses relevant intent/entity
    if (hasRerouteOrDelayIntent) {
      const troubled = shipments.find(
        (s) =>
          s.status !== 'Delivered' &&
          (
            (mentionedSupplier && s.carrier === mentionedSupplier.name) ||
            (mentionedBranch && s.dest === mentionedBranch) ||
            (/\b(reroute|route|delay|delayed|missing|anomaly|corridor|expedite)\b/i.test(lower) && (s.status === 'Missing Anomaly' || s.status === 'Delayed'))
          )
      );
      if (troubled) {
        const routePlan = DM.optimizeRoute(troubled.origin, troubled.dest, troubled.qty, state, policies, troubled);
        if (routePlan) {
          trace.push(`Rerouting troubled shipment ${troubled.id} (${troubled.status}) via ${routePlan.pathLabels.join(' -> ')}`);
          return {
            status: 'executed',
            provider: 'Fallback (Rule-based)',
            matchedRule: `corridor_reroute (${troubled.id})`,
            thought: `Shipment ${troubled.id} (${troubled.carrier}, ${troubled.status}) degrades network resilience; ${routePlan.pathLabels.join(' → ')} via ${routePlan.modeLabel} bypasses corridor penalties.`,
            action_taken: `Applied optimized alternate route ${routePlan.pathLabels.join(' → ')} to ${troubled.id}.`,
            affected_branches: routePlan.path,
            sdg_delta: {
              sdg9: '+9% resilience recovery',
              sdg12: '0 waste',
              sdg13: `${routePlan.deltaCo2Kg >= 0 ? '+' : ''}${routePlan.deltaCo2Kg} kg CO₂`
            },
            execution: { type: 'apply_route', shipmentId: troubled.id, routePlan },
            trace
          };
        }
      }

      if (mentionedSupplier || mentionedBranch || /\b(supplier|stock|inventory|shipment|shipments|reroute|delay|missing|corridor|audit|status)\b/i.test(lower)) {
        const critSup = mentionedSupplier || suppliers.find((s) => s.trustTier === 'Critical Risk');
        trace.push('Assessed relevant memo; no route or shortfall mutation required.');
        return {
          status: 'executed',
          provider: 'Fallback (Rule-based)',
          matchedRule: 'compliance_assessment',
          thought: critSup
            ? `Assessed ${critSup.name} (${critSup.trustTier}, ${critSup.reliabilityScore}/100): no unrouted disrupted shipments found.`
            : 'All referenced corridors, branch buffers, and carrier tiers satisfy active policies.yaml thresholds.',
          action_taken: 'Verified network compliance; no shipment mutation needed.',
          affected_branches: mentionedBranch ? [mentionedBranch] : [],
          sdg_delta: { sdg9: '0% change', sdg12: '0 reams', sdg13: '0 kg CO₂' },
          execution: { type: 'none' },
          trace
        };
      }
    }

    // Relevant keyword without matching actionable pattern (e.g., "how much does a pizza cost") -> ignore safely
    trace.push('Memo did not match an actionable supply chain command.');
    return {
      status: 'ignored',
      provider: 'Ignored',
      matchedRule: 'relevance_guardrail',
      reason: DM.MEMO_IGNORE_REASON,
      thought: 'Input lacked a specific shipment ID, branch, supplier, or operational policy instruction.',
      action_taken: 'None (ignored — no state changed).',
      affected_branches: [],
      sdg_delta: {},
      execution: { type: 'none' },
      trace
    };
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
