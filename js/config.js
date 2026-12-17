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
    defaultMode: 'geo', // 'geo' (CARTO) | 'svg' (Topology)
    cartoTileUrl:
      'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=cb1_5rle_1_014309ef2b014111225a4563',
    fallbackTileUrls: [
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
    ],
    cartoAttribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    initialCenter: [21.5, 79.5],
    initialZoom: 5
  };

  DM.NETWORK_NODES = {
    central: {
      id: 'central',
      name: 'Central Warehouse (Nagpur)',
      short: 'NGP-WH',
      x: 400,
      y: 195,
      lat: 21.1458,
      lng: 79.0882,
      stock: 4200,
      capacity: 5000,
      role: 'Distribution Hub'
    },
    delhi: {
      id: 'delhi',
      name: 'Delhi NCR',
      short: 'DEL',
      x: 360,
      y: 72,
      lat: 28.6139,
      lng: 77.2090,
      stock: 1150,
      capacity: 2000,
      role: 'Regional Branch'
    },
    mumbai: {
      id: 'mumbai',
      name: 'Mumbai',
      short: 'BOM',
      x: 215,
      y: 230,
      lat: 19.0760,
      lng: 72.8777,
      stock: 680,
      capacity: 1600,
      role: 'Regional Branch'
    },
    bengaluru: {
      id: 'bengaluru',
      name: 'Bengaluru',
      short: 'BLR',
      x: 355,
      y: 325,
      lat: 12.9716,
      lng: 77.5946,
      stock: 1420,
      capacity: 2000,
      role: 'Regional Branch'
    },
    kolkata: {
      id: 'kolkata',
      name: 'Kolkata',
      short: 'CCU',
      x: 590,
      y: 175,
      lat: 22.5726,
      lng: 88.3639,
      stock: 490,
      capacity: 1500,
      role: 'Regional Branch'
    }
  };

  DM.computeGeoPosition = function computeGeoPosition(originId, destId, progress) {
    const n1 = DM.NETWORK_NODES[originId];
    const n2 = DM.NETWORK_NODES[destId];
    if (!n1 || !n2) return { lat: 21.1458, lng: 79.0882 };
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
    ['central', 'delhi'],
    ['central', 'mumbai'],
    ['central', 'bengaluru'],
    ['central', 'kolkata'],
    ['delhi', 'mumbai'],
    ['delhi', 'kolkata'],
    ['kolkata', 'bengaluru'],
    ['mumbai', 'bengaluru']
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
    'In Transit':      { bg: 'bg-blue-500/20',    text: 'text-blue-300',    border: 'border-blue-500/40',    hex: '#3b82f6' },
    'Delayed':         { bg: 'bg-amber-500/20',   text: 'text-amber-300',   border: 'border-amber-500/40',   hex: '#f59e0b' },
    'Missing Anomaly': { bg: 'bg-rose-500/20',    text: 'text-rose-300',    border: 'border-rose-500/50',    hex: '#f43f5e' },
    'Rerouted':        { bg: 'bg-violet-500/20',  text: 'text-violet-300',  border: 'border-violet-500/40',  hex: '#a78bfa' },
    'Delivered':       { bg: 'bg-emerald-500/20', text: 'text-emerald-300', border: 'border-emerald-500/40', hex: '#10b981' }
  };

  function enrichInitialShipment(s) {
    const geo = DM.computeGeoPosition(s.origin, s.dest, s.progress);
    const now = Date.now();
    const isMissing = s.status === 'Missing Anomaly';
    const isDone = s.status === 'Delivered';
    const speedMph = isMissing || isDone ? 0 : s.status === 'Delayed' ? 24 : 58;
    return {
      ...s,
      lat: geo.lat,
      lng: geo.lng,
      speedMph,
      heading: DM.computeHeading(s.origin, s.dest),
      lastHeartbeat: isMissing ? now - (DM.HEARTBEAT_TIMEOUT_MS + 2000) : now,
      heartbeatLost: isMissing,
      breadcrumbs: [
        {
          progress: s.progress,
          lat: geo.lat,
          lng: geo.lng,
          speedMph,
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
      dest: 'delhi',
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
      dest: 'kolkata',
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
      origin: 'delhi',
      dest: 'mumbai',
      carrier: 'Western Freight Co.',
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
      dest: 'bengaluru',
      carrier: 'Bharat Logistics',
      status: 'In Transit',
      progress: 0.25,
      eta: '1h 50m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-105',
      cargo: '450 Reams A4 Standard',
      qty: 450,
      origin: 'bengaluru',
      dest: 'kolkata',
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
      origin: 'mumbai',
      dest: 'central',
      carrier: 'Western Freight Co.',
      status: 'Delivered',
      progress: 1.0,
      eta: 'Arrived',
      lastUpdate: DM.formatTime()
    }
  ].map(enrichInitialShipment);
})(typeof window !== 'undefined' ? window : globalThis);
