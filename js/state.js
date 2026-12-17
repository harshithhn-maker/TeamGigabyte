// ============================================================
// Application State, Telemetry Helpers & Mutation Methods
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

  function pushBreadcrumb(shipment, statusOverride) {
    if (!Array.isArray(shipment.breadcrumbs)) {
      shipment.breadcrumbs = [];
    }
    shipment.breadcrumbs.unshift({
      progress: shipment.progress,
      lat: shipment.lat,
      lng: shipment.lng,
      speedMph: shipment.speedMph,
      status: statusOverride || shipment.status,
      time: DM.formatTime()
    });
    if (shipment.breadcrumbs.length > 18) {
      shipment.breadcrumbs.length = 18;
    }
  }

  DM.AppState = {
    nodes: cloneNodes(DM.NETWORK_NODES),
    edges: DM.NETWORK_EDGES.map((edge) => [...edge]),
    shipments: cloneShipments(DM.INITIAL_SHIPMENTS),
    filter: 'All',
    logs: [],
    nextIdNum: 107,
    isSimRunning: true,
    unitsRebalanced: 1450,
    co2SavedKg: 312,
    selectedShipmentId: null,
    transportMode: 'local', // 'sse' | 'local'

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
      return {
        nodes: cloneNodes(this.nodes),
        edges: this.edges.map((e) => [...e]),
        shipments: cloneShipments(this.shipments),
        logs: this.logs.map((l) => ({ ...l })),
        nextIdNum: this.nextIdNum,
        isSimRunning: this.isSimRunning,
        unitsRebalanced: this.unitsRebalanced,
        co2SavedKg: this.co2SavedKg,
        serverTime: Date.now()
      };
    },

    applySnapshot(snapshot) {
      if (!snapshot) return;
      if (snapshot.nodes) this.nodes = cloneNodes(snapshot.nodes);
      if (snapshot.edges) this.edges = snapshot.edges.map((e) => [...e]);
      if (snapshot.shipments) this.shipments = cloneShipments(snapshot.shipments);
      if (Array.isArray(snapshot.logs)) this.logs = snapshot.logs.map((l) => ({ ...l }));
      if (typeof snapshot.nextIdNum === 'number') this.nextIdNum = snapshot.nextIdNum;
      if (typeof snapshot.isSimRunning === 'boolean') this.isSimRunning = snapshot.isSimRunning;
      if (typeof snapshot.unitsRebalanced === 'number') this.unitsRebalanced = snapshot.unitsRebalanced;
      if (typeof snapshot.co2SavedKg === 'number') this.co2SavedKg = snapshot.co2SavedKg;
    },

    addShipment({ origin, dest, qty, paperType, carrier }) {
      const newId = `DM-${this.nextIdNum++}`;
      this.nodes[origin].stock = Math.max(0, this.nodes[origin].stock - qty);

      const geo = DM.computeGeoPosition(origin, dest, 0.04);
      const nowStr = DM.formatTime();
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
        lastUpdate: nowStr,
        lat: geo.lat,
        lng: geo.lng,
        speedMph: 0,
        heading: DM.computeHeading(origin, dest),
        lastHeartbeat: Date.now(),
        heartbeatLost: false,
        breadcrumbs: [
          {
            progress: 0.04,
            lat: geo.lat,
            lng: geo.lng,
            speedMph: 0,
            status: 'Scheduled',
            time: nowStr
          }
        ]
      };

      this.shipments.unshift(shipment);
      return shipment;
    },

    updateStatus(id, action) {
      const s = this.shipments.find((item) => item.id === id);
      if (!s) return null;

      const now = Date.now();
      s.lastUpdate = DM.formatTime();

      if (action === 'delay') {
        s.status = 'Delayed';
        s.eta = 'Delayed (+45m)';
        s.speedMph = 22;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        pushBreadcrumb(s, 'Delayed');
      } else if (action === 'missing') {
        s.status = 'Missing Anomaly';
        s.eta = 'UNKNOWN (GPS Lost)';
        s.speedMph = 0;
        s.heartbeatLost = true;
        pushBreadcrumb(s, 'Missing Anomaly');
      } else if (action === 'reroute') {
        s.status = 'Rerouted';
        s.eta = 'Rerouted (55m)';
        s.speedMph = 64;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        this.co2SavedKg += 18;
        pushBreadcrumb(s, 'Rerouted');
      } else if (action === 'ping') {
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        if (s.status === 'Missing Anomaly') {
          s.status = 'In Transit';
          s.speedMph = 58;
          const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
          s.eta = `${remainingMins}m (Signal Restored)`;
        }
        pushBreadcrumb(s, 'GPS Ping OK');
      } else if (action === 'deliver') {
        s.status = 'Delivered';
        s.progress = 1.0;
        s.eta = 'Arrived';
        s.speedMph = 0;
        s.lastHeartbeat = now;
        s.heartbeatLost = false;
        const geo = DM.computeGeoPosition(s.origin, s.dest, 1.0);
        s.lat = geo.lat;
        s.lng = geo.lng;
        this.nodes[s.dest].stock = Math.min(
          this.nodes[s.dest].capacity,
          this.nodes[s.dest].stock + s.qty
        );
        this.unitsRebalanced += s.qty;
        pushBreadcrumb(s, 'Delivered');
      }

      return s;
    },

    stepSimulation(now = Date.now()) {
      const events = [];
      const timeoutMs = DM.HEARTBEAT_TIMEOUT_MS || 12000;

      // Check heartbeat timeouts on active shipments
      this.shipments.forEach((s) => {
        if (s.status === 'Delivered' || s.status === 'Missing Anomaly') return;
        if (s.heartbeatLost || now - s.lastHeartbeat > timeoutMs) {
          s.status = 'Missing Anomaly';
          s.eta = 'UNKNOWN (Heartbeat Timeout)';
          s.speedMph = 0;
          s.heartbeatLost = true;
          s.lastUpdate = DM.formatTime(new Date(now));
          pushBreadcrumb(s, 'Heartbeat Timeout');
          events.push({
            type: 'missing',
            id: s.id,
            message: `WATCHDOG: <strong>${s.id}</strong> missed GPS heartbeat (>12s) → flagged <b>Missing Anomaly</b>.`
          });
        }
      });

      const active = this.shipments.filter(
        (s) => s.status !== 'Delivered' && s.status !== 'Missing Anomaly'
      );

      active.forEach((s) => {
        const step =
          s.status === 'Delayed' ? 0.008 : s.status === 'Rerouted' ? 0.022 : 0.015;

        if (s.status === 'Scheduled') {
          s.status = 'In Transit';
          s.speedMph = 58;
          s.eta = '1h 30m';
          s.lastHeartbeat = now;
          s.lastUpdate = DM.formatTime(new Date(now));
          pushBreadcrumb(s, 'Departed');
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

          const baseSpeed = s.status === 'Delayed' ? 22 : s.status === 'Rerouted' ? 64 : 58;
          const jitter = Math.round((Math.random() - 0.5) * 6);
          s.speedMph = Math.max(8, baseSpeed + jitter);

          const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
          if (s.progress >= 1.0) {
            s.status = 'Delivered';
            s.eta = 'Arrived';
            s.speedMph = 0;
            this.nodes[s.dest].stock = Math.min(
              this.nodes[s.dest].capacity,
              this.nodes[s.dest].stock + s.qty
            );
            this.unitsRebalanced += s.qty;
            pushBreadcrumb(s, 'Delivered');
            events.push({
              type: 'delivered',
              id: s.id,
              message: `<strong>${s.id}</strong> arrived at ${this.nodes[s.dest].name} (<b>Delivered</b>).`
            });
          } else {
            s.eta =
              s.status === 'Delayed'
                ? `${remainingMins + 30}m (delayed)`
                : `${remainingMins}m`;

            // Record breadcrumb periodically every ~6% progress
            const lastCrumb = s.breadcrumbs[0];
            if (!lastCrumb || Math.abs(s.progress - lastCrumb.progress) >= 0.06) {
              pushBreadcrumb(s);
            }
          }
        }
      });

      return events;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
