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
    initialZoom: 7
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

  DM.STATUS_LIST = [
    'All',
    'Scheduled',
    'In Transit',
    'Delayed',
    'Missing Anomaly',
    'Rerouted',
    'Delivered'
  ];

  DM.STATUS_STYLES = {
    'Scheduled':       { bg: 'bg-slate-500/20',   text: 'text-slate-300',   border: 'border-slate-500/40',   hex: '#94a3b8' },
    'In Transit':      { bg: 'bg-blue-500/20',    text: 'text-blue-400',    border: 'border-blue-500/40',    hex: '#3b82f6' },
    'Delayed':         { bg: 'bg-amber-500/20',   text: 'text-amber-400',   border: 'border-amber-500/40',   hex: '#f59e0b' },
    'Missing Anomaly': { bg: 'bg-red-500/20',     text: 'text-red-400',     border: 'border-red-500/50',     hex: '#ef4444' },
    'Rerouted':        { bg: 'bg-purple-500/20',  text: 'text-purple-400',  border: 'border-purple-500/40',  hex: '#a855f7' },
    'Delivered':       { bg: 'bg-green-500/20',   text: 'text-green-400',   border: 'border-green-500/40',   hex: '#22c55e' }
  };

  function enrichInitialShipment(s) {
    const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress);
    const now = Date.now();
    const isMissing = s.status === 'Missing Anomaly';
    const isDone = s.status === 'Delivered';
    const speedKmh = isMissing || isDone ? 0 : s.status === 'Delayed' ? 36 : 78;
    const originName = DM.NETWORK_NODES[s.origin]?.name || s.origin;
    const destName = DM.NETWORK_NODES[s.dest]?.name || s.dest;
    const currentCity = s.currentCity || (isDone ? destName : s.progress < 0.2 ? originName : `En route (${originName} → ${destName})`);
    const defaultDate = new Date(now + 86400000).toISOString().slice(0, 10);

    return {
      ...s,
      lat: geo.lat,
      lng: geo.lng,
      speedKmh,
      heading: DM.computeHeading(s.origin, s.dest),
      currentCity,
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

  DM.INITIAL_SHIPMENTS = [
    {
      id: 'DM-101',
      cargo: '500 Reams A4 Standard',
      qty: 500,
      origin: 'central',
      dest: 'mysuru',
      carrier: 'Dunder Fleet Express',
      status: 'In Transit',
      progress: 0.42,
      eta: '1h 15m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-102',
      cargo: '750 Reams Letter Gloss',
      qty: 750,
      origin: 'central',
      dest: 'kalaburagi',
      carrier: 'Deccan Paper Haulers',
      status: 'Delayed',
      progress: 0.65,
      eta: '2h 40m (+45m)',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-103',
      cargo: '300 Reams Cardstock Pro',
      qty: 300,
      origin: 'mangaluru',
      dest: 'hubballi',
      carrier: 'Malnad Freight Co.',
      status: 'Missing Anomaly',
      progress: 0.51,
      eta: 'UNKNOWN (GPS Lost)',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-104',
      cargo: '600 Reams Recycled Eco',
      qty: 600,
      origin: 'central',
      dest: 'hubballi',
      carrier: 'Kaveri Logistics',
      status: 'In Transit',
      progress: 0.25,
      eta: '1h 50m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-105',
      cargo: '450 Reams A4 Standard',
      qty: 450,
      origin: 'hubballi',
      dest: 'kalaburagi',
      carrier: 'Dunder Fleet Express',
      status: 'Rerouted',
      progress: 0.72,
      eta: '40m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-106',
      cargo: '400 Reams Letter Gloss',
      qty: 400,
      origin: 'mangaluru',
      dest: 'central',
      carrier: 'Malnad Freight Co.',
      status: 'Delivered',
      progress: 1.0,
      eta: 'Arrived',
      lastUpdate: DM.formatTime()
    }
  ].map(enrichInitialShipment);
})(typeof window !== 'undefined' ? window : globalThis);
