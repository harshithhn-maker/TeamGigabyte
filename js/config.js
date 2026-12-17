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

  DM.NETWORK_NODES = {
    central: {
      id: 'central',
      name: 'Central Warehouse',
      short: 'HQ-WH',
      x: 400,
      y: 195,
      stock: 4200,
      capacity: 5000,
      role: 'Distribution Hub'
    },
    scranton: {
      id: 'scranton',
      name: 'Scranton',
      short: 'SCR',
      x: 180,
      y: 115,
      stock: 1150,
      capacity: 2000,
      role: 'Regional Branch'
    },
    utica: {
      id: 'utica',
      name: 'Utica',
      short: 'UTC',
      x: 210,
      y: 295,
      stock: 680,
      capacity: 1600,
      role: 'Regional Branch'
    },
    stamford: {
      id: 'stamford',
      name: 'Stamford',
      short: 'STM',
      x: 635,
      y: 285,
      stock: 1420,
      capacity: 2000,
      role: 'Regional Branch'
    },
    nashua: {
      id: 'nashua',
      name: 'Nashua',
      short: 'NSH',
      x: 615,
      y: 95,
      stock: 490,
      capacity: 1500,
      role: 'Regional Branch'
    }
  };

  DM.NETWORK_EDGES = [
    ['central', 'scranton'],
    ['central', 'utica'],
    ['central', 'stamford'],
    ['central', 'nashua'],
    ['scranton', 'utica'],
    ['scranton', 'nashua'],
    ['nashua', 'stamford'],
    ['utica', 'stamford']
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

  DM.INITIAL_SHIPMENTS = [
    {
      id: 'DM-101',
      cargo: '500 Reams A4 Standard',
      qty: 500,
      origin: 'central',
      dest: 'scranton',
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
      dest: 'nashua',
      carrier: 'Northeast Paper Haulers',
      status: 'Delayed',
      progress: 0.65,
      eta: '2h 40m (+45m)',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-103',
      cargo: '300 Reams Cardstock Pro',
      qty: 300,
      origin: 'scranton',
      dest: 'utica',
      carrier: 'Keystone Freight Co.',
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
      dest: 'stamford',
      carrier: 'Penn-Star Logistics',
      status: 'In Transit',
      progress: 0.25,
      eta: '1h 50m',
      lastUpdate: DM.formatTime()
    },
    {
      id: 'DM-105',
      cargo: '450 Reams A4 Standard',
      qty: 450,
      origin: 'stamford',
      dest: 'nashua',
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
      origin: 'utica',
      dest: 'central',
      carrier: 'Keystone Freight Co.',
      status: 'Delivered',
      progress: 1.0,
      eta: 'Arrived',
      lastUpdate: DM.formatTime()
    }
  ];
})(window);
