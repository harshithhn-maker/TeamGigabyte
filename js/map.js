// ============================================================
// Dual-Mode Network Map: CARTO Geo (Leaflet) + Topology SVG Fallback
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  let leafletMap = null;
  let geoEdgesGroup = null;
  let geoNodesGroup = null;
  const geoShipmentMarkers = new Map();
  let geoInitialized = false;
  let loadedTiles = 0;
  let tileErrors = 0;

  function openNodeInspector(nodeId) {
    const { nodes, shipments } = DM.AppState;
    const n = nodes[nodeId];
    if (!n) return;

    const pct = Math.round((n.stock / n.capacity) * 100);
    const inbound = shipments.filter((s) => s.dest === nodeId && s.status !== 'Delivered').length;
    const outbound = shipments.filter((s) => s.origin === nodeId && s.status !== 'Delivered').length;

    document.getElementById('inspectorType').textContent = `${n.role} · ${n.lat}, ${n.lng}`;
    document.getElementById('inspectorTitle').textContent = n.name;
    document.getElementById('inspectorBody').innerHTML = `
      <div class="flex justify-between"><span>Current Stock:</span><span class="font-semibold text-white">${n.stock.toLocaleString()} / ${n.capacity.toLocaleString()} reams (${pct}%)</span></div>
      <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden my-1">
        <div class="h-full ${pct < 35 ? 'bg-amber-400' : 'bg-blue-500'}" style="width:${pct}%"></div>
      </div>
      <div class="flex justify-between"><span>Inbound Active:</span><span class="text-blue-300 font-semibold">${inbound} shipment(s)</span></div>
      <div class="flex justify-between"><span>Outbound Active:</span><span class="text-emerald-300 font-semibold">${outbound} shipment(s)</span></div>
    `;
    document.getElementById('mapInspector').classList.remove('hidden');
  }

  function openShipmentInspector(shipmentId) {
    const { nodes, shipments } = DM.AppState;
    const s = shipments.find((item) => item.id === shipmentId);
    if (!s) return;

    const st = DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit'];
    const hbAgeSec = Math.max(0, Math.round((Date.now() - (s.lastHeartbeat || Date.now())) / 1000));
    const hbLabel = s.heartbeatLost ? `LOST (${hbAgeSec}s)` : `OK (${hbAgeSec}s ago)`;

    document.getElementById('inspectorType').textContent = 'Live GPS Telemetry';
    document.getElementById('inspectorTitle').textContent = `${s.id} · ${s.cargo}`;
    document.getElementById('inspectorBody').innerHTML = `
      <div class="flex justify-between"><span>Route:</span><span class="text-white font-medium">${nodes[s.origin].name} → ${nodes[s.dest].name}</span></div>
      <div class="flex justify-between"><span>GPS Fix:</span><span class="font-mono text-sky-300">${s.lat}, ${s.lng}</span></div>
      <div class="flex justify-between"><span>Speed / Heading:</span><span class="text-slate-200">${s.speedMph} mph · ${s.heading || 'N/A'}</span></div>
      <div class="flex justify-between"><span>Heartbeat:</span><span class="${s.heartbeatLost ? 'text-rose-400 font-semibold' : 'text-emerald-400'}">${hbLabel}</span></div>
      <div class="flex justify-between"><span>Status:</span><span class="px-1.5 py-0.5 rounded border text-[10px] font-semibold ${st.bg} ${st.text} ${st.border}">${s.status}</span></div>
      <div class="flex justify-between"><span>ETA:</span><span class="text-slate-200">${s.eta}</span></div>
      <div class="pt-1.5">
        <button id="inspectorTrackBtn" class="w-full py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] transition">Open Live Tracking Drawer</button>
      </div>
    `;
    document.getElementById('mapInspector').classList.remove('hidden');

    const trackBtn = document.getElementById('inspectorTrackBtn');
    if (trackBtn && typeof DM.Map.onOpenTracking === 'function') {
      trackBtn.addEventListener('click', () => DM.Map.onOpenTracking(s.id));
    }
  }

  function buildGeoNodeHtml(n) {
    const pct = Math.round((n.stock / n.capacity) * 100);
    const isLow = pct < 35;
    const isHub = n.id === 'central';
    const ringColor = isHub ? '#6366f1' : isLow ? '#f59e0b' : '#38bdf8';
    const size = isHub ? 20 : 14;
    return `
      <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;">
        <div style="width:${size}px;height:${size}px;border-radius:999px;background:#0f172a;border:3px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;">
          <div style="width:${isHub ? 6 : 4}px;height:${isHub ? 6 : 4}px;border-radius:999px;background:${ringColor};"></div>
        </div>
        <div style="margin-top:3px;padding:1px 6px;border-radius:5px;background:rgba(15,23,42,0.92);border:1px solid #334155;color:#e2e8f0;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.5);">
          ${n.short} · ${n.stock} rm
        </div>
      </div>
    `;
  }

  function buildGeoShipmentHtml(s, isSelected) {
    const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
    const showPulse = s.status === 'Missing Anomaly' || s.status === 'Delayed';
    return `
      <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;">
        <div style="padding:0 5px;border-radius:4px;background:rgba(11,17,32,0.9);border:1px solid ${color};color:${color};font-size:9.5px;font-weight:800;margin-bottom:2px;white-space:nowrap;">
          ${s.id}
        </div>
        <div style="position:relative;width:16px;height:16px;display:flex;align-items:center;justify-content:center;">
          ${isSelected ? `<span style="position:absolute;inset:-5px;border-radius:999px;border:2px dashed #38bdf8;"></span>` : ''}
          ${showPulse ? `<span class="pulse-ring" style="position:absolute;inset:-4px;border-radius:999px;border:2px solid ${color};"></span>` : ''}
          <span style="width:14px;height:14px;border-radius:999px;background:${color};border:2px solid #0b1120;box-shadow:0 2px 6px rgba(0,0,0,0.7);"></span>
        </div>
      </div>
    `;
  }

  function initGeoMap() {
    if (geoInitialized) return true;
    if (typeof global.L === 'undefined') return false;
    const container = document.getElementById('geoMap');
    if (!container) return false;

    const cfg = DM.MAP_CONFIG || {};
    const tileCandidates = [cfg.cartoTileUrl, ...(cfg.fallbackTileUrls || [])].filter(Boolean);
    let tileIndex = 0;

    leafletMap = global.L.map(container, {
      center: cfg.initialCenter || [21.5, 79.5],
      zoom: cfg.initialZoom || 5,
      zoomControl: true
    });

    const tileLayer = global.L.tileLayer(tileCandidates[0], {
      attribution: cfg.cartoAttribution || '',
      maxZoom: 19
    });

    tileLayer.on('tileload', () => {
      loadedTiles += 1;
    });

    tileLayer.on('tileerror', () => {
      tileErrors += 1;
      if (loadedTiles === 0 && tileErrors >= 4 && tileIndex < tileCandidates.length - 1) {
        tileIndex += 1;
        tileErrors = 0;
        tileLayer.setUrl(tileCandidates[tileIndex]);
        if (DM.UI && typeof DM.UI.showToast === 'function') {
          DM.UI.showToast(
            'Switching Tile Mirror',
            'Primary tile URL failed; using fallback map tiles.',
            'info'
          );
        }
      }
    });

    tileLayer.addTo(leafletMap);

    geoEdgesGroup = global.L.layerGroup().addTo(leafletMap);
    geoNodesGroup = global.L.layerGroup().addTo(leafletMap);

    const boundsCoords = Object.values(DM.AppState.nodes).map((n) => [n.lat, n.lng]);
    if (boundsCoords.length > 0) {
      leafletMap.fitBounds(boundsCoords, { padding: [42, 42] });
    }

    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(() => {
        if (leafletMap) leafletMap.invalidateSize();
      });
    }

    geoInitialized = true;
    return true;
  }

  function renderGeoMap() {
    if (!initGeoMap()) {
      DM.Map.mode = 'svg';
      renderSvgMap();
      return;
    }

    const { nodes, edges, shipments, selectedShipmentId } = DM.AppState;

    // 1. Render network edges & active GPS route trails
    geoEdgesGroup.clearLayers();
    edges.forEach(([a, b]) => {
      const n1 = nodes[a];
      const n2 = nodes[b];
      const hasMissing = shipments.some(
        (s) =>
          s.status === 'Missing Anomaly' &&
          ((s.origin === a && s.dest === b) || (s.origin === b && s.dest === a))
      );
      const hasDelayed = shipments.some(
        (s) =>
          s.status === 'Delayed' &&
          ((s.origin === a && s.dest === b) || (s.origin === b && s.dest === a))
      );
      const color = hasMissing ? '#f43f5e' : hasDelayed ? '#f59e0b' : '#475569';
      const weight = hasMissing || hasDelayed ? 3 : 2;
      const dashArray = hasMissing || hasDelayed ? '6 6' : null;

      global.L.polyline(
        [
          [n1.lat, n1.lng],
          [n2.lat, n2.lng]
        ],
        { color, weight, opacity: 0.72, dashArray }
      ).addTo(geoEdgesGroup);
    });

    shipments
      .filter((s) => s.status !== 'Delivered')
      .forEach((s) => {
        const n1 = nodes[s.origin];
        const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
        global.L.polyline(
          [
            [n1.lat, n1.lng],
            [s.lat, s.lng]
          ],
          { color, weight: 3.5, opacity: 0.85, dashArray: '4 5' }
        ).addTo(geoEdgesGroup);
      });

    // 2. Render branch nodes
    geoNodesGroup.clearLayers();
    Object.values(nodes).forEach((n) => {
      const icon = global.L.divIcon({
        className: 'dm-leaflet-divicon',
        html: buildGeoNodeHtml(n),
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      const marker = global.L.marker([n.lat, n.lng], { icon, zIndexOffset: 100 });
      marker.on('click', () => openNodeInspector(n.id));
      marker.addTo(geoNodesGroup);
    });

    // 3. Persistent shipment markers for smooth GPS interpolation
    const activeShipments = shipments.filter((s) => s.status !== 'Delivered');
    const activeIds = new Set(activeShipments.map((s) => s.id));

    for (const [id, marker] of geoShipmentMarkers.entries()) {
      if (!activeIds.has(id)) {
        leafletMap.removeLayer(marker);
        geoShipmentMarkers.delete(id);
      }
    }

    activeShipments.forEach((s) => {
      const isSelected = selectedShipmentId === s.id;
      const html = buildGeoShipmentHtml(s, isSelected);
      let marker = geoShipmentMarkers.get(s.id);

      if (!marker) {
        const icon = global.L.divIcon({
          className: 'dm-leaflet-divicon dm-leaflet-shipment',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        marker = global.L.marker([s.lat, s.lng], { icon, zIndexOffset: 300 });
        marker.on('click', () => openShipmentInspector(s.id));
        marker.addTo(leafletMap);
        marker._dmLastHtml = html;
        geoShipmentMarkers.set(s.id, marker);
      } else {
        marker.setLatLng([s.lat, s.lng]);
        if (marker._dmLastHtml !== html) {
          const el = marker.getElement();
          if (el) el.innerHTML = html;
          marker._dmLastHtml = html;
        }
      }
    });
  }

  function renderSvgMap() {
    const { nodes, edges, shipments, selectedShipmentId } = DM.AppState;
    const edgesLayer = document.getElementById('edgesLayer');
    const nodesLayer = document.getElementById('nodesLayer');
    const shipmentsLayer = document.getElementById('shipmentsLayer');

    const edgeMarkup = edges
      .map(([a, b]) => {
        const n1 = nodes[a];
        const n2 = nodes[b];
        const hasMissing = shipments.some(
          (s) =>
            s.status === 'Missing Anomaly' &&
            ((s.origin === a && s.dest === b) || (s.origin === b && s.dest === a))
        );
        const hasDelayed = shipments.some(
          (s) =>
            s.status === 'Delayed' &&
            ((s.origin === a && s.dest === b) || (s.origin === b && s.dest === a))
        );
        const stroke = hasMissing ? '#f43f5e' : hasDelayed ? '#f59e0b' : '#334155';
        const width = hasMissing || hasDelayed ? '2.5' : '1.75';
        const cls = hasMissing || hasDelayed ? 'route-animated' : '';
        return `<line x1="${n1.x}" y1="${n1.y}" x2="${n2.x}" y2="${n2.y}" stroke="${stroke}" stroke-width="${width}" stroke-opacity="0.75" class="${cls}" />`;
      })
      .join('');

    const trailMarkup = shipments
      .filter((s) => s.status !== 'Delivered')
      .map((s) => {
        const n1 = nodes[s.origin];
        const n2 = nodes[s.dest];
        const x = n1.x + (n2.x - n1.x) * s.progress;
        const y = n1.y + (n2.y - n1.y) * s.progress;
        const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
        return `<line x1="${n1.x}" y1="${n1.y}" x2="${x}" y2="${y}" stroke="${color}" stroke-width="2.5" stroke-dasharray="3 4" stroke-opacity="0.65" />`;
      })
      .join('');

    edgesLayer.innerHTML = edgeMarkup + trailMarkup;

    nodesLayer.innerHTML = Object.values(nodes)
      .map((n) => {
        const pct = Math.round((n.stock / n.capacity) * 100);
        const isLow = pct < 35;
        const isHub = n.id === 'central';
        const ringColor = isHub ? '#6366f1' : isLow ? '#f59e0b' : '#38bdf8';
        return `
          <g class="cursor-pointer node-item" data-node="${n.id}" transform="translate(${n.x}, ${n.y})">
            <circle r="${isHub ? 22 : 16}" fill="#0f172a" stroke="${ringColor}" stroke-width="${isHub ? 3 : 2}" />
            <circle r="${isHub ? 7 : 5}" fill="${ringColor}" />
            <rect x="-46" y="${isHub ? 26 : 21}" width="92" height="19" rx="5" fill="#0f172a" fill-opacity="0.9" stroke="#334155" stroke-width="1" />
            <text x="0" y="${isHub ? 39 : 34}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="600">${n.short} · ${n.stock} rm</text>
          </g>
        `;
      })
      .join('');

    document.querySelectorAll('.node-item').forEach((el) => {
      el.addEventListener('click', () => openNodeInspector(el.dataset.node));
    });

    const activeShipments = shipments.filter((s) => s.status !== 'Delivered');
    const activeIds = new Set(activeShipments.map((s) => s.id));

    Array.from(shipmentsLayer.querySelectorAll('.shipment-item')).forEach((el) => {
      if (!activeIds.has(el.dataset.shipment)) {
        el.remove();
      }
    });

    const SVG_NS = 'http://www.w3.org/2000/svg';
    activeShipments.forEach((s) => {
      const n1 = nodes[s.origin];
      const n2 = nodes[s.dest];
      const x = n1.x + (n2.x - n1.x) * s.progress;
      const y = n1.y + (n2.y - n1.y) * s.progress;
      const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
      const showPulse = s.status === 'Missing Anomaly' || s.status === 'Delayed';
      const isSelected = selectedShipmentId === s.id;

      let g = shipmentsLayer.querySelector(`.shipment-item[data-shipment="${s.id}"]`);
      if (!g) {
        g = document.createElementNS(SVG_NS, 'g');
        g.setAttribute('class', 'cursor-pointer shipment-item');
        g.setAttribute('data-shipment', s.id);
        g.addEventListener('click', () => openShipmentInspector(s.id));
        shipmentsLayer.appendChild(g);
      }

      g.style.transform = `translate(${x}px, ${y}px)`;
      g.innerHTML = `
        ${isSelected ? `<circle r="14" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="3 2" />` : ''}
        ${showPulse ? `<circle r="10" fill="none" stroke="${color}" stroke-width="2" class="pulse-ring" />` : ''}
        <circle r="8" fill="${color}" stroke="#0b1120" stroke-width="2" />
        <text x="0" y="-12" text-anchor="middle" fill="${color}" font-size="9.5" font-weight="700" style="text-shadow: 0 1px 3px #000;">${s.id}</text>
      `;
    });
  }

  function syncModeUI(mode) {
    const geoEl = document.getElementById('geoMap');
    const svgEl = document.getElementById('networkSvg');
    const geoBtn = document.getElementById('mapModeGeoBtn');
    const svgBtn = document.getElementById('mapModeSvgBtn');

    if (geoEl && svgEl) {
      geoEl.classList.toggle('hidden', mode !== 'geo');
      svgEl.classList.toggle('hidden', mode === 'geo');
    }

    if (geoBtn && svgBtn) {
      geoBtn.className =
        mode === 'geo'
          ? 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-600 text-white transition'
          : 'px-2 py-0.5 rounded-md text-[10px] font-semibold text-slate-400 hover:text-white transition';
      svgBtn.className =
        mode === 'svg'
          ? 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-600 text-white transition'
          : 'px-2 py-0.5 rounded-md text-[10px] font-semibold text-slate-400 hover:text-white transition';
    }
  }

  const initialMode =
    typeof global.L !== 'undefined' && (DM.MAP_CONFIG?.defaultMode || 'geo') === 'geo'
      ? 'geo'
      : 'svg';

  DM.Map = {
    mode: initialMode,
    onOpenTracking: null,

    setMode(nextMode) {
      if (nextMode === 'geo' && typeof global.L === 'undefined') {
        this.mode = 'svg';
        syncModeUI('svg');
        if (DM.UI && typeof DM.UI.showToast === 'function') {
          DM.UI.showToast('Leaflet Unavailable', 'Using offline Topology SVG map.', 'info');
        }
        renderSvgMap();
        return;
      }

      this.mode = nextMode === 'geo' ? 'geo' : 'svg';
      syncModeUI(this.mode);
      this.render();
      if (this.mode === 'geo' && leafletMap) {
        setTimeout(() => leafletMap.invalidateSize(), 50);
      }
    },

    render() {
      syncModeUI(this.mode);
      if (this.mode === 'geo') {
        renderGeoMap();
      } else {
        renderSvgMap();
      }
    },

    closeInspector() {
      document.getElementById('mapInspector').classList.add('hidden');
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
