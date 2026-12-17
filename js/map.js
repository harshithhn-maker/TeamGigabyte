// ============================================================
// Dual-Mode Network Map: OpenStreetMap (Leaflet) + Topology SVG Fallback
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  let leafletMap = null;
  let geoEdgesGroup = null;
  let geoNodesGroup = null;
  const geoBranchMarkers = new Map();
  const geoShipmentMarkers = new Map();
  let geoInitialized = false;
  let loadedTiles = 0;
  let tileErrors = 0;

  let previewMap = null;
  let previewLayer = null;
  let drawerMap = null;
  let drawerLayer = null;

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
      <div class="flex justify-between"><span>Current Stock:</span><span class="font-mono tabular-nums font-semibold text-white">${n.stock.toLocaleString()} / ${n.capacity.toLocaleString()} units
      (${pct}%)</span></div>
      <div class="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden my-1">
        <div class="h-full ${pct < 35 ? 'bg-amber-500' : 'bg-blue-500'}" style="width:${pct}%"></div>
      </div>
      <div class="flex justify-between"><span>Inbound Active:</span><span class="font-mono tabular-nums text-blue-400 font-semibold">${inbound} shipment(s)</span></div>
      <div class="flex justify-between"><span>Outbound Active:</span><span class="font-mono tabular-nums text-green-400 font-semibold">${outbound} shipment(s)</span></div>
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
      <div class="flex justify-between"><span>Now At:</span><span class="text-slate-200">${s.currentCity || nodes[s.origin].name}</span></div>
      <div class="flex justify-between"><span>GPS Fix:</span><span class="font-mono tabular-nums text-blue-400">${s.lat}, ${s.lng}</span></div>
      <div class="flex justify-between"><span>Speed / Heading:</span><span class="font-mono tabular-nums text-slate-200">${s.speedKmh} km/h · ${s.heading || 'N/A'}</span></div>
      <div class="flex justify-between"><span>Heartbeat:</span><span class="tabular-nums ${s.heartbeatLost ? 'text-red-400 font-semibold' : 'text-green-400'}">${hbLabel}</span></div>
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
    const ringColor = isHub ? '#3b82f6' : isLow ? '#f59e0b' : '#22c55e';
    const size = isHub ? 20 : 14;
    return `
      <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;">
        <div style="width:${size}px;height:${size}px;border-radius:999px;background:#0f172a;border:3px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;">
          <div style="width:${isHub ? 6 : 4}px;height:${isHub ? 6 : 4}px;border-radius:999px;background:${ringColor};"></div>
        </div>
        <div style="margin-top:3px;padding:1px 6px;border-radius:5px;background:rgba(15,23,42,0.94);border:1px solid #334155;color:#e2e8f0;font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.5);">
          ${n.short} · ${n.stock} units
        </div>
      </div>
    `;
  }

  function buildGeoShipmentHtml(s, isSelected) {
    const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
    const showPulse = s.status === 'Missing Anomaly' || s.status === 'Delayed';
    return `
      <div style="position:relative;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;pointer-events:auto;cursor:pointer;">
        <div style="padding:0 5px;border-radius:4px;background:rgba(15,23,42,0.94);border:1px solid ${color};color:${color};font-size:9.5px;font-weight:800;font-variant-numeric:tabular-nums;margin-bottom:2px;white-space:nowrap;">
          ${s.id}
        </div>
        <div style="position:relative;width:16px;height:16px;display:flex;align-items:center;justify-content:center;">
          ${isSelected ? `<span style="position:absolute;inset:-5px;border-radius:999px;border:2px dashed #3b82f6;"></span>` : ''}
          ${showPulse ? `<span class="pulse-ring" style="position:absolute;inset:-4px;border-radius:999px;border:2px solid ${color};"></span>` : ''}
          <span style="width:14px;height:14px;border-radius:999px;background:${color};border:2px solid #0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.7);"></span>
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
    const tileCandidates = [cfg.tileUrl, ...(cfg.fallbackTileUrls || [])].filter(Boolean);
    let tileIndex = 0;

    leafletMap = global.L.map(container, {
      center: cfg.initialCenter || [14.8, 76.1],
      zoom: cfg.initialZoom || 7,
      minZoom: cfg.minZoom || 6,
      maxZoom: cfg.maxZoom || 18,
      maxBounds: cfg.maxBounds || [
        [10.5, 72.5],
        [19.5, 79.8]
      ],
      maxBoundsViscosity: 0.9,
      zoomControl: true
    });

    const tileLayer = global.L.tileLayer(tileCandidates[0], {
      attribution: cfg.attribution || '',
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
      const color = hasMissing ? '#ef4444' : hasDelayed ? '#f59e0b' : '#334155';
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

    // 2. Persistent branch markers (prevents click loss & flicker on 1s ticks)
    Object.values(nodes).forEach((n) => {
      const html = buildGeoNodeHtml(n);
      let marker = geoBranchMarkers.get(n.id);
      if (!marker) {
        const icon = global.L.divIcon({
          className: 'dm-leaflet-divicon',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        marker = global.L.marker([n.lat, n.lng], { icon, zIndexOffset: 100 });
        marker.on('click', () => openNodeInspector(n.id));
        marker.addTo(geoNodesGroup);
        marker._dmLastHtml = html;
        geoBranchMarkers.set(n.id, marker);
      } else if (marker._dmLastHtml !== html) {
        const el = marker.getElement();
        if (el) el.innerHTML = html;
        marker._dmLastHtml = html;
      }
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
        const stroke = hasMissing ? '#ef4444' : hasDelayed ? '#f59e0b' : '#334155';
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
        const ringColor = isHub ? '#3b82f6' : isLow ? '#f59e0b' : '#22c55e';
        return `
          <g class="cursor-pointer node-item" data-node="${n.id}" transform="translate(${n.x}, ${n.y})">
            <circle r="${isHub ? 22 : 16}" fill="#0f172a" stroke="${ringColor}" stroke-width="${isHub ? 3 : 2}" />
            <circle r="${isHub ? 7 : 5}" fill="${ringColor}" />
            <rect x="-52" y="${isHub ? 26 : 21}" width="104" height="19" rx="5" fill="#0f172a" fill-opacity="0.92" stroke="#334155" stroke-width="1" />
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
        ${isSelected ? `<circle r="14" fill="none" stroke="#3b82f6" stroke-width="2" stroke-dasharray="3 2" />` : ''}
        ${showPulse ? `<circle r="10" fill="none" stroke="${color}" stroke-width="2" class="pulse-ring" />` : ''}
        <circle r="8" fill="${color}" stroke="#0f172a" stroke-width="2" />
        <text x="0" y="-12" text-anchor="middle" fill="${color}" font-size="9.5" font-weight="700" style="text-shadow: 0 1px 3px #000;">${s.id}</text>
      `;
    });
  }

  function buildPinBadgeHtml(label, bgHex) {
    return `
      <div style="transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;">
        <div style="padding:2px 6px;border-radius:5px;background:#0f172a;border:1px solid ${bgHex};color:#f8fafc;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.6);">
          ${label}
        </div>
        <div style="width:10px;height:10px;border-radius:999px;background:${bgHex};border:2px solid #0f172a;margin-top:2px;"></div>
      </div>
    `;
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
    userSelectedSvg: false,
    zoomLocked: false,
    onOpenTracking: null,

    toggleZoomLock() {
      this.zoomLocked = !this.zoomLocked;
      if (leafletMap) {
        if (this.zoomLocked) {
          leafletMap.scrollWheelZoom.disable();
          leafletMap.doubleClickZoom.disable();
          leafletMap.touchZoom.disable();
          leafletMap.boxZoom.disable();
          if (leafletMap.zoomControl) leafletMap.zoomControl.remove();
          leafletMap.setMinZoom(leafletMap.getZoom());
        } else {
          const cfg = DM.MAP_CONFIG || {};
          leafletMap.setMinZoom(cfg.minZoom || 6);
          leafletMap.scrollWheelZoom.enable();
          leafletMap.doubleClickZoom.enable();
          leafletMap.touchZoom.enable();
          leafletMap.boxZoom.enable();
          if (leafletMap.zoomControl) leafletMap.zoomControl.addTo(leafletMap);
        }
      }
      const btn = document.getElementById('mapZoomLockBtn');
      if (btn) {
        btn.textContent = this.zoomLocked ? 'Zoom Locked' : 'Lock Zoom';
        btn.className = this.zoomLocked
          ? 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-600 text-white border border-amber-500 transition'
          : 'px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-900 text-slate-300 border border-slate-700 hover:text-white transition';
      }
      return this.zoomLocked;
    },

    onLeafletReady() {
      if (!this.userSelectedSvg && (DM.MAP_CONFIG?.defaultMode || 'geo') === 'geo') {
        this.setMode('geo');
      }
    },

    setMode(nextMode) {
      if (nextMode === 'svg') {
        this.userSelectedSvg = true;
      } else if (nextMode === 'geo') {
        this.userSelectedSvg = false;
      }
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

    renderDispatchPreview(originId, destId) {
      const container = document.getElementById('dispatchPreviewMap');
      if (!container) return;
      const n1 = DM.AppState.nodes[originId];
      const n2 = DM.AppState.nodes[destId];
      if (!n1 || !n2) return;

      if (typeof global.L === 'undefined') {
        container.innerHTML = `<div class="h-full flex items-center justify-center text-[11px] text-slate-400">${n1.name} → ${n2.name}</div>`;
        return;
      }

      if (!previewMap) {
        const cfg = DM.MAP_CONFIG || {};
        previewMap = global.L.map(container, {
          center: cfg.initialCenter || [14.8, 76.1],
          zoom: 6,
          minZoom: cfg.minZoom || 6,
          maxZoom: cfg.maxZoom || 18,
          maxBounds: cfg.maxBounds || [
            [10.5, 72.5],
            [19.5, 79.8]
          ],
          maxBoundsViscosity: 0.9,
          zoomControl: false,
          attributionControl: false
        });
        global.L.tileLayer(cfg.tileUrl, { maxZoom: 18 }).addTo(previewMap);
        previewLayer = global.L.layerGroup().addTo(previewMap);
      }

      previewLayer.clearLayers();
      global.L.marker([n1.lat, n1.lng], {
        icon: global.L.divIcon({
          className: 'dm-leaflet-divicon',
          html: buildPinBadgeHtml(`From: ${n1.short}`, '#22c55e'),
          iconSize: [0, 0]
        })
      }).addTo(previewLayer);

      if (originId !== destId) {
        global.L.marker([n2.lat, n2.lng], {
          icon: global.L.divIcon({
            className: 'dm-leaflet-divicon',
            html: buildPinBadgeHtml(`To: ${n2.short}`, '#ef4444'),
            iconSize: [0, 0]
          })
        }).addTo(previewLayer);

        global.L.polyline(
          [
            [n1.lat, n1.lng],
            [n2.lat, n2.lng]
          ],
          { color: '#3b82f6', weight: 3, opacity: 0.9 }
        ).addTo(previewLayer);
        previewMap.fitBounds(
          [
            [n1.lat, n1.lng],
            [n2.lat, n2.lng]
          ],
          { padding: [32, 32] }
        );
      } else {
        previewMap.setView([n1.lat, n1.lng], 8);
      }

      setTimeout(() => previewMap && previewMap.invalidateSize(), 40);
    },

    renderOrderTrackMap(shipment) {
      const container = document.getElementById('drawerRouteMap');
      if (!container || !shipment) return;
      const n1 = DM.AppState.nodes[shipment.origin];
      const n2 = DM.AppState.nodes[shipment.dest];
      if (!n1 || !n2) return;

      const color = (DM.STATUS_STYLES[shipment.status] || DM.STATUS_STYLES['In Transit']).hex;

      if (typeof global.L === 'undefined') {
        const pct = Math.round(shipment.progress * 100);
        container.innerHTML = `
          <div class="h-full flex flex-col justify-center px-4 text-xs text-slate-300">
            <div class="flex justify-between text-[11px] mb-1">
              <span class="text-green-400">From: ${n1.name}</span>
              <span class="text-red-400">To: ${n2.name}</span>
            </div>
            <div class="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full" style="width:${pct}%;background:${color};"></div>
            </div>
          </div>`;
        return;
      }

      if (!drawerMap) {
        const cfg = DM.MAP_CONFIG || {};
        drawerMap = global.L.map(container, {
          center: cfg.initialCenter || [14.8, 76.1],
          zoom: 6,
          minZoom: cfg.minZoom || 6,
          maxZoom: cfg.maxZoom || 18,
          maxBounds: cfg.maxBounds || [
            [10.5, 72.5],
            [19.5, 79.8]
          ],
          maxBoundsViscosity: 0.9,
          zoomControl: true,
          attributionControl: false
        });
        global.L.tileLayer(cfg.tileUrl, { maxZoom: 18 }).addTo(drawerMap);
        drawerLayer = global.L.layerGroup().addTo(drawerMap);
      }

      drawerLayer.clearLayers();

      // Covered route (coloured line)
      global.L.polyline(
        [
          [n1.lat, n1.lng],
          [shipment.lat, shipment.lng]
        ],
        { color, weight: 4, opacity: 0.95 }
      ).addTo(drawerLayer);

      // Remaining route (grey dashed line)
      global.L.polyline(
        [
          [shipment.lat, shipment.lng],
          [n2.lat, n2.lng]
        ],
        { color: '#64748b', weight: 3, opacity: 0.85, dashArray: '5 5' }
      ).addTo(drawerLayer);

      // From / To markers
      global.L.marker([n1.lat, n1.lng], {
        icon: global.L.divIcon({
          className: 'dm-leaflet-divicon',
          html: buildPinBadgeHtml(`From: ${n1.short}`, '#22c55e'),
          iconSize: [0, 0]
        })
      }).addTo(drawerLayer);

      global.L.marker([n2.lat, n2.lng], {
        icon: global.L.divIcon({
          className: 'dm-leaflet-divicon',
          html: buildPinBadgeHtml(`To: ${n2.short}`, '#ef4444'),
          iconSize: [0, 0]
        })
      }).addTo(drawerLayer);

      // Live position marker
      if (shipment.status !== 'Delivered') {
        global.L.circleMarker([shipment.lat, shipment.lng], {
          radius: 7,
          color: '#0f172a',
          weight: 2,
          fillColor: color,
          fillOpacity: 1
        }).addTo(drawerLayer);
      }

      if (drawerMap._dmFittedId !== shipment.id) {
        drawerMap.fitBounds(
          [
            [n1.lat, n1.lng],
            [n2.lat, n2.lng]
          ],
          { padding: [34, 34] }
        );
        drawerMap._dmFittedId = shipment.id;
      }

      setTimeout(() => drawerMap && drawerMap.invalidateSize(), 40);
    },

    closeInspector() {
      document.getElementById('mapInspector').classList.add('hidden');
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
