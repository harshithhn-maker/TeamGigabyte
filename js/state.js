// ============================================================
// Application State & Mutation Methods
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

  DM.AppState = {
    nodes: cloneNodes(DM.NETWORK_NODES),
    edges: DM.NETWORK_EDGES.map((edge) => [...edge]),
    shipments: DM.INITIAL_SHIPMENTS.map((shipment) => ({ ...shipment })),
    filter: 'All',
    logs: [],
    nextIdNum: 107,
    isSimRunning: true,
    unitsRebalanced: 1450,
    co2SavedKg: 312,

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

    addShipment({ origin, dest, qty, paperType, carrier }) {
      const newId = `DM-${this.nextIdNum++}`;
      this.nodes[origin].stock = Math.max(0, this.nodes[origin].stock - qty);

      const shipment = {
        id: newId,
        cargo: `${qty} Reams ${paperType}`,
        qty,
        origin,
        dest,
        carrier,
        status: 'Scheduled',
        progress: 0.04,
        eta: '1h 35m',
        lastUpdate: DM.formatTime()
      };

      this.shipments.unshift(shipment);
      return shipment;
    },

    updateStatus(id, action) {
      const s = this.shipments.find((item) => item.id === id);
      if (!s) return null;
      s.lastUpdate = DM.formatTime();

      if (action === 'delay') {
        s.status = 'Delayed';
        s.eta = 'Delayed (+45m)';
      } else if (action === 'missing') {
        s.status = 'Missing Anomaly';
        s.eta = 'UNKNOWN (GPS Lost)';
      } else if (action === 'reroute') {
        s.status = 'Rerouted';
        s.eta = 'Rerouted (55m)';
        this.co2SavedKg += 18;
      } else if (action === 'deliver') {
        s.status = 'Delivered';
        s.progress = 1.0;
        s.eta = 'Arrived';
        this.nodes[s.dest].stock = Math.min(
          this.nodes[s.dest].capacity,
          this.nodes[s.dest].stock + s.qty
        );
        this.unitsRebalanced += s.qty;
      }

      return s;
    }
  };
})(window);
