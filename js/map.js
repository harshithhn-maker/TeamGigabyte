// ============================================================
// SVG Network Topology Renderer & Inspector Card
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

    document.getElementById('inspectorType').textContent = n.role;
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
    document.getElementById('inspectorType').textContent = 'Shipment Telemetry';
    document.getElementById('inspectorTitle').textContent = `${s.id} · ${s.cargo}`;
    document.getElementById('inspectorBody').innerHTML = `
      <div class="flex justify-between"><span>Route:</span><span class="text-white font-medium">${nodes[s.origin].name} → ${nodes[s.dest].name}</span></div>
      <div class="flex justify-between"><span>Carrier:</span><span class="text-slate-200">${s.carrier}</span></div>
      <div class="flex justify-between"><span>Progress:</span><span class="text-white font-semibold">${Math.round(s.progress * 100)}%</span></div>
      <div class="flex justify-between"><span>Status:</span><span class="px-1.5 py-0.5 rounded border text-[10px] font-semibold ${st.bg} ${st.text} ${st.border}">${s.status}</span></div>
      <div class="flex justify-between"><span>ETA:</span><span class="text-slate-200">${s.eta}</span></div>
    `;
    document.getElementById('mapInspector').classList.remove('hidden');
  }

  DM.Map = {
    render() {
      const { nodes, edges, shipments } = DM.AppState;
      const edgesLayer = document.getElementById('edgesLayer');
      const nodesLayer = document.getElementById('nodesLayer');
      const shipmentsLayer = document.getElementById('shipmentsLayer');

      // Edges
      edgesLayer.innerHTML = edges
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

      // Shipment markers
      shipmentsLayer.innerHTML = shipments
        .map((s) => {
          if (s.status === 'Delivered') return '';
          const n1 = nodes[s.origin];
          const n2 = nodes[s.dest];
          const x = n1.x + (n2.x - n1.x) * s.progress;
          const y = n1.y + (n2.y - n1.y) * s.progress;
          const color = (DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit']).hex;
          const showPulse = s.status === 'Missing Anomaly' || s.status === 'Delayed';

          return `
            <g class="cursor-pointer shipment-item" data-shipment="${s.id}" transform="translate(${x}, ${y})">
              ${showPulse ? `<circle r="10" fill="none" stroke="${color}" stroke-width="2" class="pulse-ring" />` : ''}
              <circle r="8" fill="${color}" stroke="#0b1120" stroke-width="2" />
              <text x="0" y="-12" text-anchor="middle" fill="${color}" font-size="9.5" font-weight="700" style="text-shadow: 0 1px 3px #000;">${s.id}</text>
            </g>
          `;
        })
        .join('');

      document.querySelectorAll('.node-item').forEach((el) => {
        el.addEventListener('click', () => openNodeInspector(el.dataset.node));
      });
      document.querySelectorAll('.shipment-item').forEach((el) => {
        el.addEventListener('click', () => openShipmentInspector(el.dataset.shipment));
      });
    },

    closeInspector() {
      document.getElementById('mapInspector').classList.add('hidden');
    }
  };
})(window);
