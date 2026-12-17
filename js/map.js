// ============================================================
// SVG Network Topology Renderer, Smooth Markers & Inspector Card
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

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

  DM.Map = {
    onOpenTracking: null,

    render() {
      const { nodes, edges, shipments, selectedShipmentId } = DM.AppState;
      const edgesLayer = document.getElementById('edgesLayer');
      const nodesLayer = document.getElementById('nodesLayer');
      const shipmentsLayer = document.getElementById('shipmentsLayer');

      // Edges + Active Breadcrumb Progress Trails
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

      // Nodes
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

      // Persistent SVG Shipment Markers for Smooth CSS Interpolation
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
    },

    closeInspector() {
      document.getElementById('mapInspector').classList.add('hidden');
    }
  };
})(window);
