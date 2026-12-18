// ============================================================
// UI Renderers: KPIs, Order Track, Restock, Logs, Toasts & Drawer
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  const LOG_COLORS = {
    info: 'border-slate-600 bg-slate-900/80 text-slate-300',
    transit: 'border-blue-500/50 bg-blue-500/10 text-blue-200',
    delay: 'border-amber-500/50 bg-amber-500/10 text-amber-200',
    missing: 'border-red-500/60 bg-red-500/15 text-red-200',
    reroute: 'border-purple-500/50 bg-purple-500/10 text-purple-200',
    delivered: 'border-green-500/50 bg-green-500/10 text-green-200'
  };

  const LOG_BADGES = {
    info: 'SYS',
    transit: 'TRN',
    delay: 'DLY',
    missing: 'ALT',
    reroute: 'RRT',
    delivered: 'DLV'
  };

  const TOAST_BORDERS = {
    info: 'border-blue-500/60',
    delay: 'border-amber-500/60',
    missing: 'border-red-500/70',
    delivered: 'border-green-500/60',
    reroute: 'border-purple-500/60'
  };

  function buildRowActions(shipment) {
    const trackBtn = `<button data-track-id="${shipment.id}" title="Open Live Tracking" class="track-btn shrink-0 px-2 py-1 rounded bg-blue-500/15 hover:bg-blue-500/30 border border-blue-500/30 text-blue-300 text-[10px] font-semibold transition">Track</button>`;

    if (shipment.status === 'Delivered') {
      return trackBtn;
    }

    const middleBtn =
      shipment.status === 'Missing Anomaly'
        ? `<button data-action="ping" data-id="${shipment.id}" title="Ping GPS Signal" class="action-btn shrink-0 px-2 py-1 rounded bg-blue-500/20 hover:bg-blue-500/35 border border-blue-500/40 text-blue-200 text-[10px] font-semibold transition">Ping GPS</button>`
        : `<button data-action="missing" data-id="${shipment.id}" title="Flag Missing Anomaly" class="action-btn shrink-0 px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/30 text-red-300 text-[10px] font-semibold transition">Missing</button>`;

    return `
      ${trackBtn}
      ${middleBtn}
      <button data-action="reroute" data-id="${shipment.id}" title="Reroute Shipment" class="action-btn shrink-0 px-2 py-1 rounded bg-purple-500/15 hover:bg-purple-500/30 border border-purple-500/30 text-purple-300 text-[10px] font-semibold transition">Reroute</button>
      <button data-action="deliver" data-id="${shipment.id}" title="Mark Delivered" class="action-btn shrink-0 px-2 py-1 rounded bg-green-500/15 hover:bg-green-500/30 border border-green-500/30 text-green-300 text-[10px] font-semibold transition">Deliver</button>
    `;
  }

  DM.UI = {
    onShipmentAction: null,
    onPrefillOrder: null,

    populateProductDropdowns(typeSelectId, productSelectId, selectedType, selectedProduct) {
      const typeEl = document.getElementById(typeSelectId);
      const prodEl = document.getElementById(productSelectId);
      if (!typeEl || !prodEl) return;

      const catalog = DM.PRODUCT_CATALOG || {};
      const types = Object.keys(catalog);
      if (typeEl.options.length === 0) {
        typeEl.innerHTML = types.map((t) => `<option value="${t}">${t}</option>`).join('');
      }
      if (selectedType && catalog[selectedType]) {
        typeEl.value = selectedType;
      }

      const activeType = typeEl.value || types[0];
      const products = catalog[activeType] || [];
      prodEl.innerHTML = products.map((p) => `<option value="${p}">${p}</option>`).join('');
      if (selectedProduct && products.includes(selectedProduct)) {
        prodEl.value = selectedProduct;
      }
    },

    populateTransportModeDropdown(selectedModeId) {
      const modeEl = document.getElementById('formMode');
      if (!modeEl) return;
      const modes = Object.values(DM.AppState.transportModes || DM.TRANSPORT_MODES || {});
      const prev = selectedModeId || modeEl.value || 'medium_truck';
      modeEl.innerHTML = modes
        .map(
          (m) =>
            `<option value="${m.modeId}">${m.label} (Max ${m.capacityReams} rm · ${m.co2FactorKgPerTkm} kg/t-km)</option>`
        )
        .join('');
      if (modes.some((m) => m.modeId === prev)) {
        modeEl.value = prev;
      }
    },

    renderPreOrderPreview() {
      const originEl = document.getElementById('formOrigin');
      const destEl = document.getElementById('formDest');
      const typeEl = document.getElementById('formProductType');
      const prodEl = document.getElementById('formProduct');
      const qtyEl = document.getElementById('formQty');
      const modeEl = document.getElementById('formMode');
      if (!originEl || !destEl || !qtyEl || !modeEl || typeof DM.computePreOrderPreview !== 'function') {
        return null;
      }

      const originId = originEl.value;
      const destId = destEl.value;
      const productType = typeEl ? typeEl.value : 'Paper & Office Supplies';
      const productName = prodEl ? prodEl.value : 'A4 Standard Reams';
      const skuId = DM.resolveSku ? DM.resolveSku(productName, productType) : 'SKU-A4';
      const qty = Math.max(1, parseInt(qtyEl.value, 10) || 1);
      const modeId = modeEl.value || 'medium_truck';

      const preview = DM.computePreOrderPreview({
        originId,
        destId,
        skuId,
        productName,
        qty,
        modeId,
        inventoryItems: DM.AppState.restockItems,
        shipments: DM.AppState.shipments
      });

      const distLabel = document.getElementById('previewDistanceLabel');
      const sdg9El = document.getElementById('previewSdg9');
      const sdg12El = document.getElementById('previewSdg12');
      const sdg13El = document.getElementById('previewSdg13');
      const poolBanner = document.getElementById('poolOfferBanner');
      const poolText = document.getElementById('poolOfferText');
      const poolBtn = document.getElementById('poolOfferBtn');
      const alertBox = document.getElementById('carbonAlertBox');
      const alertMsg = document.getElementById('carbonAlertMessage');

      if (distLabel) distLabel.textContent = `${preview.distanceKm} km · ${preview.mode.label}`;
      if (sdg9El) {
        sdg9El.innerHTML = preview.recommendedQty > 0
          ? `<span class="text-green-400 font-semibold">+${Math.min(qty, preview.recommendedQty)} gap fill</span> (Need ${preview.recommendedQty})`
          : `<span class="text-blue-300">Covered (${preview.stockOnHand} on hand + ${preview.incomingQty} in)</span>`;
      }
      if (sdg12El) {
        sdg12El.innerHTML = preview.excessQty > 0
          ? `<span class="text-amber-400 font-semibold">⚠ +${preview.excessQty} excess</span> (Rec: ${preview.recommendedQty})`
          : `<span class="text-green-400 font-semibold">Optimal (0 excess)</span>`;
      }
      if (sdg13El) {
        sdg13El.innerHTML = `<span class="font-semibold text-white">${preview.co2Kg} kg CO₂</span>`;
      }

      if (poolBanner && poolText && poolBtn) {
        if (preview.bestPool) {
          poolBanner.classList.remove('hidden');
          poolText.textContent = `Active ${preview.bestPool.shipment.id} on ${originId} → ${destId} has ${preview.bestPool.freeReams} reams spare capacity.`;
          poolBtn.textContent = `Pool with ${preview.bestPool.shipment.id} (${preview.bestPool.freeReams} reams free)`;
          poolBtn.dataset.poolId = preview.bestPool.shipment.id;
        } else {
          poolBanner.classList.add('hidden');
          delete poolBtn.dataset.poolId;
        }
      }

      if (alertBox && alertMsg) {
        const c = preview.carbonAlert;
        const savedKg = c ? Number(c.savedKg || 0) : 0;
        const altLabel = c ? (c.targetLabel || c.greenerLabel || c.mode_label || c.name || 'Greener Option') : '';
        if (c && savedKg > 0) {
          alertBox.classList.remove('hidden');
          alertMsg.innerHTML = `Dispatching now via <b>${preview.mode.label}</b> emits <b class="text-amber-300">+${c.penaltyKg} kg CO₂</b> compared to <b>${altLabel}</b> (which saves <b class="text-green-400">${savedKg} kg CO₂</b>).`;
        } else {
          alertBox.classList.add('hidden');
        }
      }

      return preview;
    },

    renderLogs() {
      const eventLogEl = document.getElementById('eventLog');
      eventLogEl.innerHTML = DM.AppState.logs
        .map(
          (entry) => `
          <div class="border-l-2 rounded-r-lg px-2.5 py-2 ${LOG_COLORS[entry.type] || LOG_COLORS.info}">
            <div class="flex items-center justify-between text-[10px] opacity-75 mb-0.5">
              <span class="font-bold tracking-wider">${LOG_BADGES[entry.type] || 'SYS'}</span>
              <span class="font-mono tabular-nums">${entry.timestamp}</span>
            </div>
            <div class="leading-snug">${entry.message}</div>
          </div>
        `
        )
        .join('');
    },

    lastToastSig: '',
    lastToastAt: 0,

    showToast(title, message, type = 'info') {
      const sig = `${type}|${title}|${message}`;
      const now = Date.now();
      if (sig === this.lastToastSig && now - this.lastToastAt < 1500) {
        return;
      }
      this.lastToastSig = sig;
      this.lastToastAt = now;

      const container = document.getElementById('toastContainer');
      const toast = document.createElement('div');
      toast.className = `toast-enter pointer-events-auto bg-slate-800 border ${TOAST_BORDERS[type] || TOAST_BORDERS.info} rounded-xl p-3 shadow-2xl text-xs`;
      toast.innerHTML = `
        <div class="font-bold text-white">${title}</div>
        <div class="text-slate-300 mt-0.5">${message}</div>
      `;
      container.appendChild(toast);
      setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s ease';
        setTimeout(() => toast.remove(), 300);
      }, 3800);
    },

    updateSimControls() {
      const running = DM.AppState.isSimRunning;
      const mode = DM.AppState.transportMode;

      document.getElementById('liveText').textContent = running
        ? mode === 'sse'
          ? 'Stream: SSE LIVE'
          : 'Stream: LOCAL LIVE'
        : 'Telemetry: PAUSED';

      document.getElementById('liveBadge').className = running
        ? 'flex items-center gap-2 px-3 py-1.5 rounded-lg bg-green-500/10 border border-green-500/30 text-green-400 text-xs font-medium'
        : 'flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-xs font-medium';

      document.getElementById('livePing').classList.toggle('hidden', !running);
      document.getElementById('liveDot').className = running
        ? 'relative inline-flex rounded-full h-2 w-2 bg-green-500'
        : 'relative inline-flex rounded-full h-2 w-2 bg-slate-500';

      document.getElementById('pauseIcon').classList.toggle('hidden', !running);
      document.getElementById('playIcon').classList.toggle('hidden', running);
      document.getElementById('toggleSimLabel').textContent = running ? 'Pause Sim' : 'Resume Sim';
    },

    updateKPIs() {
      const { shipments, unitsRebalanced, co2SavedKg } = DM.AppState;
      const todayStr = new Date().toISOString().slice(0, 10);
      const active = shipments.filter((s) => s.status !== 'Delivered').length;
      const inTransit = shipments.filter(
        (s) =>
          s.status === 'In Transit' ||
          s.status === 'Out for Delivery' ||
          s.status === 'Dispatched' ||
          s.status === 'Rerouted'
      ).length;
      const delayedOrOverdue = shipments.filter(
        (s) =>
          s.status === 'Delayed' ||
          (s.status !== 'Delivered' && s.expectedDelivery && s.expectedDelivery < todayStr)
      ).length;
      const missing = shipments.filter((s) => s.status === 'Missing Anomaly').length;
      const delivered = shipments.filter((s) => s.status === 'Delivered').length;

      document.getElementById('kpiActive').textContent = active;
      document.getElementById('kpiInTransit').textContent = inTransit;
      document.getElementById('kpiDelayed').textContent = delayedOrOverdue;
      document.getElementById('kpiMissing').textContent = missing;
      document.getElementById('kpiDelivered').textContent = delivered;

      const breakdown =
        typeof DM.computeSdgBreakdown === 'function'
          ? DM.computeSdgBreakdown(DM.AppState)
          : {
              sdg9: { scorePct: 100 },
              sdg12: { total: Math.round(Number(unitsRebalanced || 1450)) },
              sdg13: { totalDisplay: String(co2SavedKg ?? 312) }
            };
      this.latestSdgBreakdown = breakdown;

      document.getElementById('sdg9Val').textContent = `${breakdown.sdg9.scorePct}%`;
      document.getElementById('sdg12Val').textContent = breakdown.sdg12.total.toLocaleString();
      document.getElementById('sdg13Val').textContent = `${breakdown.sdg13.totalDisplay} kg`;
    },

    activeSdgModal: null,

    openSdgModal(metricKey) {
      this.activeSdgModal = metricKey;
      const modal = document.getElementById('sdgBreakdownModal');
      if (modal) modal.classList.remove('hidden');
      this.renderSdgModal();
    },

    closeSdgModal() {
      this.activeSdgModal = null;
      const modal = document.getElementById('sdgBreakdownModal');
      if (modal) modal.classList.add('hidden');
    },

    renderSdgModal() {
      const key = this.activeSdgModal;
      if (!key) return;
      const modal = document.getElementById('sdgBreakdownModal');
      if (!modal || modal.classList.contains('hidden')) return;

      const breakdown =
        this.latestSdgBreakdown ||
        (typeof DM.computeSdgBreakdown === 'function' ? DM.computeSdgBreakdown(DM.AppState) : null);
      if (!breakdown) return;

      const badgeEl = document.getElementById('sdgModalBadge');
      const titleEl = document.getElementById('sdgModalTitle');
      const subtitleEl = document.getElementById('sdgModalSubtitle');
      const formulaEl = document.getElementById('sdgModalFormula');
      const totalEl = document.getElementById('sdgModalTotal');
      const bodyEl = document.getElementById('sdgModalBody');

      if (key === 'sdg9') {
        const s = breakdown.sdg9;
        badgeEl.textContent = 'SDG 9';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-blue-500/20 text-blue-300 border-blue-500/40';
        titleEl.textContent = 'Industry, Innovation & Infrastructure · Network Resilience';
        subtitleEl.textContent = 'Regional fulfillment ratio adjusted for active delay and missing-telemetry weights';
        formulaEl.textContent = `(Fulfilled Demand ÷ Total Regional Demand) × 100 = (${s.fulfilledDemand} ÷ ${s.totalDemand}) × 100`;
        totalEl.textContent = `${s.scorePct}%`;
        totalEl.className = 'text-xl font-bold font-mono tabular-nums text-blue-400 mt-0.5';

        const penaltyHtml = s.penaltyItems.length
          ? s.penaltyItems
              .map(
                (p) => `
              <div class="bg-slate-900 border ${p.status === 'Missing Anomaly' ? 'border-red-500/40' : 'border-amber-500/40'} rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <span class="font-mono font-bold text-white">${p.id}</span>
                  <span class="text-slate-300 ml-1.5">${p.route}</span>
                  <div class="text-[11px] text-slate-400">${p.reason}</div>
                </div>
                <span class="font-mono font-semibold ${p.status === 'Missing Anomaly' ? 'text-red-400' : 'text-amber-400'}">-${p.penalty.toFixed(2)}</span>
              </div>
            `
              )
              .join('')
          : `<div class="bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-3 text-green-300 font-semibold text-center">No active penalties — 100%</div>`;

        bodyEl.innerHTML = `
          <div class="grid grid-cols-3 gap-2">
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Fulfilled / On-Time Weight</div>
              <div class="text-base font-bold font-mono tabular-nums text-white mt-0.5">${s.fulfilledDemand}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Total Regional Demand</div>
              <div class="text-base font-bold font-mono tabular-nums text-white mt-0.5">${s.totalDemand}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Delivered + On-Time</div>
              <div class="text-base font-bold font-mono tabular-nums text-green-400 mt-0.5">${s.deliveredCount} + ${s.onTimeActiveCount}</div>
            </div>
          </div>
          <div>
            <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Penalty Breakdown</div>
            <div class="space-y-1.5">${penaltyHtml}</div>
          </div>
          <div class="border-t border-slate-700 pt-2.5 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>Reference: UN DESA Goal 9 (Target 9.1 · Resilient Infrastructure)</span>
            <a href="https://sdgs.un.org/goals/goal9" target="_blank" rel="noopener" class="text-blue-400 hover:underline font-medium">sdgs.un.org/goals/goal9 ↗</a>
          </div>
        `;
      } else if (key === 'sdg12') {
        const s = breakdown.sdg12;
        badgeEl.textContent = 'SDG 12';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-amber-500/20 text-amber-300 border-amber-500/40';
        titleEl.textContent = 'Responsible Consumption & Production · Reams Saved';
        subtitleEl.textContent = 'Itemized running sum of baseline savings, delivered rebalances, and waste penalties';
        formulaEl.textContent = `Baseline (${s.baselineReams.toLocaleString()}) + Delivered (${s.deliveredSum.toLocaleString()}) − Penalties (${s.overstockPenalties.toLocaleString()})`;
        totalEl.textContent = s.total.toLocaleString();
        totalEl.className = 'text-xl font-bold font-mono tabular-nums text-amber-300 mt-0.5';

        const rowsHtml = s.rows
          .map(
            (r) => `
            <tr class="hover:bg-slate-800/60">
              <td class="py-2 px-3 font-medium text-white">${r.label}</td>
              <td class="py-2 px-3 text-slate-400">${r.detail}</td>
              <td class="py-2 px-3 text-right font-mono tabular-nums font-semibold ${r.delta >= 0 ? 'text-green-400' : 'text-red-400'}">${r.delta >= 0 ? '+' : ''}${r.delta.toLocaleString()}</td>
            </tr>
          `
          )
          .join('');

        bodyEl.innerHTML = `
          <div class="overflow-x-auto bg-slate-900 border border-slate-700 rounded-xl">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-700 text-[10px] uppercase tracking-wider text-slate-400">
                  <th class="py-2 px-3">Contributor</th>
                  <th class="py-2 px-3">Category</th>
                  <th class="py-2 px-3 text-right">Reams Delta</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800">${rowsHtml}</tbody>
              <tfoot>
                <tr class="border-t border-slate-600 bg-slate-950/60 font-bold">
                  <td class="py-2 px-3 text-white" colspan="2">Total Reams Saved</td>
                  <td class="py-2 px-3 text-right font-mono tabular-nums text-amber-300">${s.total.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div class="border-t border-slate-700 pt-2.5 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>Reference: UN Statistics Division — Official SDG Indicator Framework (2026)</span>
            <a href="https://unstats.un.org/sdgs/indicators/indicators-list/" target="_blank" rel="noopener" class="text-amber-300 hover:underline font-medium">unstats.un.org SDG Indicators ↗</a>
          </div>
        `;
      } else if (key === 'sdg13') {
        const s = breakdown.sdg13;
        badgeEl.textContent = 'SDG 13';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-green-500/20 text-green-300 border-green-500/40';
        titleEl.textContent = 'Climate Action · CO₂ Emissions Saved';
        subtitleEl.textContent = 'Per-shipment & pooled route emissions reduction compared against truck baseline';
        formulaEl.textContent = `Σ (Baseline CO₂ − Actual CO₂) = ${s.totalBaselineKg} − ${s.totalActualKg}`;
        totalEl.textContent = `${s.totalDisplay} kg`;
        totalEl.className = 'text-xl font-bold font-mono tabular-nums text-green-400 mt-0.5';

        const rowsHtml = s.rows
          .map(
            (r) => `
            <tr class="hover:bg-slate-800/60">
              <td class="py-2 px-3 font-medium text-white whitespace-nowrap">${r.idLabel}</td>
              <td class="py-2 px-3 text-slate-300 whitespace-nowrap">${r.mode}</td>
              <td class="py-2 px-3 text-right font-mono tabular-nums text-slate-300">${r.baselineKg.toFixed(2)}</td>
              <td class="py-2 px-3 text-right font-mono tabular-nums text-slate-300">${r.actualKg.toFixed(2)}</td>
              <td class="py-2 px-3 text-right font-mono tabular-nums font-semibold text-green-400">+${r.savedKg.toFixed(2)}</td>
            </tr>
          `
          )
          .join('');

        const overrideNote = s.overrideCount > 0
          ? `<div class="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-[11px] text-amber-200">${s.overrideCount} manual carbon override event(s) logged in Audit Trail without crediting emission savings.</div>`
          : '';

        bodyEl.innerHTML = `
          <div class="overflow-x-auto bg-slate-900 border border-slate-700 rounded-xl">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-700 text-[10px] uppercase tracking-wider text-slate-400">
                  <th class="py-2 px-3">Shipment ID / Event</th>
                  <th class="py-2 px-3">Mode</th>
                  <th class="py-2 px-3 text-right">Baseline (kg)</th>
                  <th class="py-2 px-3 text-right">Actual (kg)</th>
                  <th class="py-2 px-3 text-right">Saved (kg)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800">${rowsHtml}</tbody>
              <tfoot>
                <tr class="border-t border-slate-600 bg-slate-950/60 font-bold">
                  <td class="py-2 px-3 text-white" colspan="2">Total</td>
                  <td class="py-2 px-3 text-right font-mono tabular-nums text-slate-300">${s.totalBaselineKg.toFixed(2)}</td>
                  <td class="py-2 px-3 text-right font-mono tabular-nums text-slate-300">${s.totalActualKg.toFixed(2)}</td>
                  <td class="py-2 px-3 text-right font-mono tabular-nums text-green-400">${s.totalDisplay} kg</td>
                </tr>
              </tfoot>
            </table>
          </div>
          ${overrideNote}
          <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-[11px] text-slate-300 space-y-1">
            <div><span class="font-semibold text-white">Reference Emission Factor:</span> UK DESNZ 2026 avg laden articulated truck = <span class="font-mono text-green-300">0.07926 kg CO₂e/t·km</span> TTW (paired with Rail <span class="font-mono">0.026</span>, Medium Truck <span class="font-mono">0.11</span>).</div>
            <div class="flex flex-wrap items-center gap-3 text-[11px]">
              <a href="https://ghgprotocol.org/sites/default/files/2022-12/Chapter4.pdf" target="_blank" rel="noopener" class="text-green-400 hover:underline">GHG Protocol Scope 3 Cat. 4 ↗</a>
              <a href="https://smartfreightcentre.org/page/glec" target="_blank" rel="noopener" class="text-green-400 hover:underline">GLEC Framework v3.3 / ISO 14083 ↗</a>
            </div>
          </div>
        `;
      }
    },

    renderFilterBar() {
      const bar = document.getElementById('filterBar');
      bar.innerHTML = DM.STATUS_LIST.map((st) => {
        const active = DM.AppState.filter === st;
        return `<button data-filter="${st}" class="filter-btn px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
          active
            ? 'bg-blue-600 border-blue-500 text-white'
            : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-700'
        }">${st}</button>`;
      }).join('');

      bar.querySelectorAll('.filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          DM.AppState.filter = btn.dataset.filter;
          this.renderFilterBar();
          this.renderTable();
        });
      });
    },

    renderTable() {
      const { nodes, shipments, filter } = DM.AppState;
      const tbody = document.getElementById('shipmentTableBody');
      const emptyState = document.getElementById('emptyTableState');
      const refreshedEl = document.getElementById('lastRefreshedLabel');
      if (refreshedEl) {
        refreshedEl.textContent = `Auto-refresh 3s · ${DM.AppState.lastRefreshed || DM.formatTime()}`;
      }

      const filtered =
        filter === 'All' ? shipments : shipments.filter((s) => s.status === filter);

      if (filtered.length === 0) {
        tbody.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
      }
      emptyState.classList.add('hidden');

      const now = Date.now();
      const todayStr = new Date().toISOString().slice(0, 10);
      const getAnomalyHover = (s, hbAgeSec, pct) => {
        const etaStr = String(s.eta || '');
        const isOverdue = Boolean(s.status !== 'Delivered' && s.expectedDelivery && s.expectedDelivery < todayStr);
        if (s.status === 'Missing Anomaly') {
          let title = 'Missing Telemetry Anomaly';
          if (/Heartbeat Timeout/i.test(etaStr) || (s.heartbeatLost && !/GPS Lost/i.test(etaStr))) {
            title = 'GPS Heartbeat Timeout (>12s)';
          } else if (/GPS Lost/i.test(etaStr)) {
            title = 'GPS Signal Lost (Telemetry Blackout)';
          }
          const detail = `No telemetry for ${hbAgeSec}s · ${pct}% route · Last fix: ${s.currentCity || nodes[s.origin]?.name || s.origin}${isOverdue ? ` · Overdue (${s.expectedDelivery})` : ''}`;
          return { title, detail, accent: 'text-red-300', border: 'border-red-500/50' };
        }
        if (s.status === 'Delayed' || isOverdue) {
          const title = isOverdue && s.status !== 'Delayed' ? 'Overdue Delivery Target' : 'Transit / Supplier Delay';
          const detail = `${s.eta || 'Schedule lag'} · ${s.carrier}${isOverdue ? ` · Target ${s.expectedDelivery}` : ''}`;
          return { title, detail, accent: 'text-amber-300', border: 'border-amber-500/50' };
        }
        if (s.silentDrop) {
          return {
            title: 'GPS Dead-Zone (Weak Signal)',
            detail: `Last ping ${hbAgeSec}s ago · Watchdog countdown active`,
            accent: 'text-amber-300',
            border: 'border-amber-500/50'
          };
        }
        return null;
      };
      tbody.innerHTML = filtered
        .map((s) => {
          const st = DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit'];
          const pct = Math.round(s.progress * 100);
          const isDone = s.status === 'Delivered';
          const hbAgeSec = Math.max(0, Math.round((now - (s.lastHeartbeat || now)) / 1000));
          const anomalyInfo = getAnomalyHover(s, hbAgeSec, pct);
          const hbBadge = isDone
            ? '<span class="text-green-400">Arrived</span>'
            : s.heartbeatLost
              ? `<span class="text-red-400 font-semibold">TIMEOUT (${hbAgeSec}s)</span>`
              : `<span class="text-blue-400">${s.lat}, ${s.lng} · ${s.speedKmh} km/h</span>`;

          const isSelected = DM.AppState.selectedShipmentId === s.id;
          return `
            <tr data-shipment-row="${s.id}" class="${isSelected ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-500/40' : 'hover:bg-slate-700/40'} transition">
              <td class="py-3 px-3 font-mono tabular-nums font-bold text-white whitespace-nowrap">${s.id}</td>
              <td class="py-3 px-3 text-slate-300 whitespace-nowrap">${s.productType || 'Electronics'}</td>
              <td class="py-3 px-3 text-white font-medium whitespace-nowrap">
                <div class="flex items-center gap-1.5">
                  <span>${s.product || s.cargo}</span>
                  ${s.isPooled ? `<span class="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[9px] font-semibold">Pooled (${(s.items || []).length || 2})</span>` : ''}
                </div>
                <div class="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">${hbBadge}</div>
              </td>
              <td class="py-3 px-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">${s.qty}</td>
              <td class="py-3 px-3 whitespace-nowrap">
                <span class="text-slate-300">${nodes[s.origin].name}</span>
                <span class="text-slate-500 mx-1">→</span>
                <span class="text-white font-medium">${nodes[s.dest].name}</span>
              </td>
              <td class="py-3 px-3 text-slate-200 whitespace-nowrap">
                <div>${s.currentCity || nodes[s.origin].name}</div>
                <div class="text-[10px] text-slate-400">${s.modeLabel || 'Medium Rigid Truck'} · ${s.carrier}</div>
              </td>
              <td class="py-3 px-3 min-w-[130px]">
                <div class="flex items-center justify-between text-[11px] mb-1">
                  <span class="font-mono tabular-nums text-slate-300 font-medium">${pct}%</span>
                  <span class="${s.status === 'Missing Anomaly' ? 'text-red-400 font-semibold' : 'text-slate-400'}">${s.eta}</span>
                </div>
                <div class="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div class="h-full transition-all duration-300" style="width:${pct}%; background-color:${st.hex};"></div>
                </div>
                <div class="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">Target: ${s.expectedDelivery || '—'}</div>
              </td>
              <td class="py-3 px-3 whitespace-nowrap">
                ${
                  anomalyInfo
                    ? `<div class="dm-anomaly-wrap" tabindex="0" title="${anomalyInfo.title}: ${anomalyInfo.detail}">
                        <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-help ${st.bg} ${st.text} ${st.border}">
                          <span class="w-1.5 h-1.5 rounded-full" style="background-color:${st.hex};"></span>
                          ${s.status}
                        </span>
                        <div class="dm-anomaly-tip ${anomalyInfo.border}">
                          <div class="text-[10px] font-bold uppercase tracking-wider ${anomalyInfo.accent}">${anomalyInfo.title}</div>
                          <div class="text-[10px] text-slate-300 mt-0.5 leading-snug">${anomalyInfo.detail}</div>
                        </div>
                      </div>`
                    : `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${st.bg} ${st.text} ${st.border}">
                        <span class="w-1.5 h-1.5 rounded-full" style="background-color:${st.hex};"></span>
                        ${s.status}
                      </span>`
                }
              </td>
              <td class="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5">
                  ${buildRowActions(s)}
                </div>
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('.action-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof this.onShipmentAction === 'function') {
            this.onShipmentAction(btn.dataset.id, btn.dataset.action);
          }
        });
      });

      tbody.querySelectorAll('.track-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.openTrackingDrawer(btn.dataset.trackId);
        });
      });

      const idList = document.getElementById('shipmentIdList');
      if (idList) {
        idList.innerHTML = shipments
          .map((s) => `<option value="${s.id}">${s.product || s.cargo} → ${nodes[s.dest].name}</option>`)
          .join('');
      }
    },

    restockBranchFilter: 'All',
    restockActionOnly: true,
    restockSearchQuery: '',

    syncRestockForms(source = 'restock', populateInputs = false) {
      const rBranch = document.getElementById('restockBranch');
      const rType = document.getElementById('restockProductType');
      const rProd = document.getElementById('restockProduct');
      const uBranch = document.getElementById('usageBranch');
      const uType = document.getElementById('usageProductType');
      const uProd = document.getElementById('usageProduct');
      if (!rBranch || !rType || !rProd || !uBranch || !uType || !uProd) return;

      const srcBranch = source === 'usage' ? uBranch.value : rBranch.value;
      const srcType = source === 'usage' ? uType.value : rType.value;
      const srcProd = source === 'usage' ? uProd.value : rProd.value;

      rBranch.value = srcBranch;
      uBranch.value = srcBranch;
      this.populateProductDropdowns('restockProductType', 'restockProduct', srcType, srcProd);
      this.populateProductDropdowns('usageProductType', 'usageProduct', rType.value, rProd.value);

      const branchId = rBranch.value;
      const product = rProd.value;
      const match = (DM.AppState.restockItems || []).find(
        (r) =>
          r.branchId === branchId &&
          String(r.product || '').toLowerCase() === String(product || '').toLowerCase()
      );
      const stockText = match ? `Live Stock: ${match.stockOnHand} units` : 'Live Stock: 0 (new SKU)';
      const rBadge = document.getElementById('restockFormStockBadge');
      const uBadge = document.getElementById('usageFormStockBadge');
      if (rBadge) rBadge.textContent = stockText;
      if (uBadge) uBadge.textContent = stockText;

      if (populateInputs) {
        const stockInput = document.getElementById('restockStockInput');
        const leadInput = document.getElementById('restockDeliveryDays');
        const safetyInput = document.getElementById('restockSafetyDays');
        if (stockInput) stockInput.value = match ? match.stockOnHand : 0;
        if (leadInput) leadInput.value = match ? match.deliveryDays : 2;
        if (safetyInput) safetyInput.value = match ? match.safetyDays : 2;
      }
    },

    renderRestock() {
      const tbody = document.getElementById('restockTableBody');
      if (!tbody) return;

      const { restockItems, nodes } = DM.AppState;
      const allItems = Array.isArray(restockItems) ? [...restockItems] : [];
      const query = String(this.restockSearchQuery || '').trim().toLowerCase();

      const branchFiltered = allItems.filter((r) => {
        if (this.restockBranchFilter !== 'All' && r.branchId !== this.restockBranchFilter) {
          return false;
        }
        if (query) {
          const branchLabel = String(nodes[r.branchId]?.name || r.branchId).toLowerCase();
          const prodLabel = String(r.product || '').toLowerCase();
          const typeLabel = String(r.productType || '').toLowerCase();
          if (!prodLabel.includes(query) && !typeLabel.includes(query) && !branchLabel.includes(query)) {
            return false;
          }
        }
        return true;
      });

      const actionCount = typeof DM.getActionNeededRestockItems === 'function'
        ? DM.getActionNeededRestockItems(branchFiltered).length
        : branchFiltered.filter(
            (r) => Boolean(r.speedUpShipmentId) || Number(r.suggestedOrderQty || 0) > 0
          ).length;

      let items = this.restockActionOnly
        ? (typeof DM.getActionNeededRestockItems === 'function'
            ? DM.getActionNeededRestockItems(branchFiltered)
            : branchFiltered.filter(
                (r) => Boolean(r.speedUpShipmentId) || Number(r.suggestedOrderQty || 0) > 0
              ))
        : branchFiltered;

      items.sort((a, b) => {
        const da = a.daysUntilRunout === null || a.daysUntilRunout === undefined ? Number.POSITIVE_INFINITY : Number(a.daysUntilRunout);
        const db = b.daysUntilRunout === null || b.daysUntilRunout === undefined ? Number.POSITIVE_INFINITY : Number(b.daysUntilRunout);
        if (da !== db) return da - db;
        return Number(b.suggestedOrderQty || 0) - Number(a.suggestedOrderQty || 0);
      });

      const actionBtnEl = document.getElementById('restockActionOnlyBtn');
      const showAllBtnEl = document.getElementById('restockShowAllBtn');
      if (actionBtnEl) {
        actionBtnEl.textContent = `Action Needed Only (${actionCount})`;
        actionBtnEl.setAttribute('aria-pressed', this.restockActionOnly ? 'true' : 'false');
        actionBtnEl.className = this.restockActionOnly
          ? 'px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/50 text-amber-200 text-xs font-semibold transition'
          : 'px-2.5 py-1 rounded-md text-slate-300 hover:text-white border border-transparent text-xs font-semibold transition';
      }
      if (showAllBtnEl) {
        showAllBtnEl.textContent = `Show All (${branchFiltered.length})`;
        showAllBtnEl.setAttribute('aria-pressed', !this.restockActionOnly ? 'true' : 'false');
        showAllBtnEl.className = !this.restockActionOnly
          ? 'px-2.5 py-1 rounded-md bg-blue-600 border border-blue-500 text-white text-xs font-semibold transition'
          : 'px-2.5 py-1 rounded-md text-slate-300 hover:text-white border border-transparent text-xs font-semibold transition';
      }

      tbody.innerHTML = items.length
        ? items
            .map((r) => {
              const branchName = nodes[r.branchId]?.name || r.branchId;
              const isUrgent = Boolean(r.speedUpShipmentId);
              const needsOrder = !isUrgent && r.suggestedOrderQty > 0;
              const recClass = isUrgent
                ? 'bg-red-500/15 text-red-300 border-red-500/40'
                : needsOrder
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-green-500/15 text-green-300 border-green-500/40';

              const daysLeftDisplay = r.daysUntilRunout !== null && r.daysUntilRunout !== undefined
                ? `${r.daysUntilRunout} d`
                : '—';
              const daysLeftClass =
                r.daysUntilRunout !== null && r.daysUntilRunout <= r.deliveryDays
                  ? 'text-red-400 font-bold'
                  : r.daysUntilRunout !== null && r.daysUntilRunout <= r.deliveryDays + r.safetyDays
                    ? 'text-amber-300 font-semibold'
                    : 'text-slate-300';

              const actionBtn = isUrgent
                ? `<button data-expedite-id="${r.speedUpShipmentId}" class="expedite-btn px-2 py-1 rounded bg-purple-500/20 hover:bg-purple-500/35 border border-purple-500/40 text-purple-200 text-[10px] font-semibold transition">Speed Up</button>`
                : needsOrder
                  ? `<button data-order-branch="${r.branchId}" data-order-type="${r.productType}" data-order-product="${r.product}" data-order-qty="${r.suggestedOrderQty}" class="order-restock-btn px-2 py-1 rounded bg-blue-500/20 hover:bg-blue-500/35 border border-blue-500/40 text-blue-200 text-[10px] font-semibold transition">Order ${r.suggestedOrderQty}</button>`
                  : `<span class="text-[10px] text-green-400">OK</span>`;

              const recHtml = isUrgent
                ? `Speed up · <button type="button" data-inspect-ship="${r.speedUpShipmentId}" title="Inspect ${r.speedUpShipmentId} on Ledger &amp; Map" class="restock-ship-link font-mono font-bold underline decoration-dotted text-white hover:text-blue-300 transition">${r.speedUpShipmentId}</button> · ETA <span class="font-mono">${r.speedUpShipmentEta || 'Pending'}</span>`
                : r.recommendation;

              return `
                <tr class="hover:bg-slate-700/30 transition">
                  <td class="py-2 px-3 text-slate-200 whitespace-nowrap">${branchName}</td>
                  <td class="py-2 px-3 text-white font-medium whitespace-nowrap">
                    <div>${r.product}</div>
                    <div class="text-[10px] text-slate-400">${r.productType}</div>
                  </td>
                  <td class="py-2 px-3 font-mono tabular-nums text-white font-semibold">${r.stockOnHand}</td>
                  <td class="py-2 px-3 font-mono tabular-nums text-slate-300">${r.avgDailyUsage}/day</td>
                  <td class="py-2 px-3 font-mono tabular-nums text-blue-400 font-semibold">${r.incomingQty}</td>
                  <td class="py-2 px-3 font-mono tabular-nums text-slate-400">${r.deliveryDays}d / ${r.safetyDays}d</td>
                  <td class="py-2 px-3 font-mono tabular-nums whitespace-nowrap ${daysLeftClass}">${daysLeftDisplay}</td>
                  <td class="py-2 px-3 font-mono tabular-nums ${r.daysUntilRunout !== null && r.daysUntilRunout <= r.deliveryDays ? 'text-red-400 font-semibold' : 'text-slate-300'}">${r.runOutDate}</td>
                  <td class="py-2 px-3 whitespace-nowrap">
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${recClass}">${recHtml}</span>
                  </td>
                  <td class="py-2 px-3 text-right whitespace-nowrap">${actionBtn}</td>
                </tr>
              `;
            })
            .join('')
        : `<tr><td colspan="10" class="py-5 text-center text-slate-400">${
            this.restockActionOnly
              ? `No action-needed items right now — click "Show All (${branchFiltered.length})" to view healthy SKUs.`
              : 'No items match the selected filter.'
          }</td></tr>`;

      tbody.querySelectorAll('.expedite-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof this.onShipmentAction === 'function') {
            this.onShipmentAction(btn.dataset.expediteId, 'reroute');
          }
        });
      });

      tbody.querySelectorAll('.order-restock-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof this.onPrefillOrder === 'function') {
            this.onPrefillOrder({
              dest: btn.dataset.orderBranch,
              productType: btn.dataset.orderType,
              product: btn.dataset.orderProduct,
              qty: Number(btn.dataset.orderQty)
            });
          }
        });
      });

      tbody.querySelectorAll('.restock-ship-link').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const shipId = btn.dataset.inspectShip;
          if (!shipId) return;
          if (this.activeCheckpointView !== 'all' && this.activeCheckpointView !== 'cp1') {
            this.setCheckpointView('all');
          }
          DM.AppState.filter = 'All';
          this.renderFilterBar();
          this.openTrackingDrawer(shipId);
          this.renderTable();
          const row = document.querySelector(`#shipmentTableBody [data-shipment-row="${shipId}"]`);
          if (row && typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        });
      });

      const activeId = typeof document !== 'undefined' && document.activeElement ? document.activeElement.id : '';
      const isTypingRestock = ['restockStockInput', 'restockDeliveryDays', 'restockSafetyDays'].includes(activeId);
      this.syncRestockForms('restock', !isTypingRestock);
    },

    supplierSortKey: 'reliabilityScore',
    supplierSortDir: 'desc',

    renderSupplierScorecard() {
      const tbody = document.getElementById('supplierTableBody');
      const bannerEl = document.getElementById('supplierBackupBanner');
      if (!tbody || !bannerEl) return;

      const rawList = Array.isArray(DM.AppState.suppliers) && DM.AppState.suppliers.length > 0
        ? DM.AppState.suppliers
        : typeof DM.computeSupplierScorecard === 'function'
          ? DM.computeSupplierScorecard(DM.AppState.shipments)
          : [];

      const sortKey = this.supplierSortKey || 'reliabilityScore';
      const dirMult = this.supplierSortDir === 'asc' ? 1 : -1;
      const items = [...rawList].sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        if (typeof va === 'string' && typeof vb === 'string') {
          return va.localeCompare(vb) * dirMult;
        }
        const na = va === null || va === undefined ? -1 : Number(va);
        const nb = vb === null || vb === undefined ? -1 : Number(vb);
        const diff = na - nb;
        if (diff !== 0) return diff * dirMult;
        return String(a.name).localeCompare(String(b.name));
      });

      const criticalList = rawList.filter((s) => s.trustTier === 'Critical Risk');
      const bestBackup = typeof DM.pickRecommendedBackupVendor === 'function'
        ? DM.pickRecommendedBackupVendor(rawList)
        : null;
      const formatOnTimeSummary = (sup) => {
        if (sup.onTimeRatePct === null || sup.onTimeRatePct === undefined) {
          return 'In Transit (0 completed)';
        }
        const denom = sup.completedShipments || sup.totalShipments;
        return `${sup.onTimeRatePct}% on-time (${sup.deliveredOnTime}/${denom})`;
      };

      if (criticalList.length > 0 && bestBackup) {
        const worst = [...criticalList].sort(
          (a, b) =>
            a.reliabilityScore - b.reliabilityScore ||
            b.missingAnomalyCount - a.missingAnomalyCount
        )[0];
        const affected = (DM.AppState.shipments || []).find(
          (sh) => sh.carrier === worst.name && sh.status !== 'Delivered'
        );
        const rerouteBtn = affected
          ? `<button id="supplierBackupRerouteBtn" type="button" data-reroute-id="${affected.id}" class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold transition shrink-0">Reroute ${affected.id} via ${bestBackup.name}</button>`
          : '';
        bannerEl.className = 'bg-red-500/10 border border-red-500/40 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs';
        bannerEl.innerHTML = `
          <div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-red-300">Recommended Backup Vendor Alert</div>
            <div class="text-slate-200 mt-0.5">
              <strong class="text-red-300">${worst.name}</strong> dropped to <span class="font-mono font-bold text-red-400">${worst.reliabilityScore}/100 (Critical Risk)</span>.
              Recommended Backup Vendor: <strong class="text-green-400">${bestBackup.name}</strong> (<span class="font-mono text-green-300">${bestBackup.reliabilityScore}/100 · ${bestBackup.trustTier} · ${formatOnTimeSummary(bestBackup)} · ${bestBackup.avgDelayHrs}h avg delay</span>).
            </div>
          </div>
          ${rerouteBtn}
        `;
        const btn = document.getElementById('supplierBackupRerouteBtn');
        if (btn) {
          btn.addEventListener('click', () => {
            if (typeof this.onShipmentAction === 'function') {
              this.onShipmentAction(btn.dataset.rerouteId, 'reroute');
            }
          });
        }
      } else if (bestBackup) {
        bannerEl.className = 'bg-green-500/10 border border-green-500/30 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs';
        bannerEl.innerHTML = `
          <div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-green-300">Recommended Backup Vendor Status</div>
            <div class="text-slate-200 mt-0.5">
              No Critical Risk carriers detected. Top standby carrier: <strong class="text-green-400">${bestBackup.name}</strong> (<span class="font-mono text-green-300">${bestBackup.reliabilityScore}/100 · ${bestBackup.trustTier} · ${formatOnTimeSummary(bestBackup)} · ${bestBackup.avgDelayHrs}h avg delay</span>).
            </div>
          </div>
        `;
      }

      tbody.innerHTML = items.length
        ? items
            .map((sup) => {
              const tierCls =
                sup.trustTier === 'Trusted'
                  ? 'bg-green-500/15 text-green-300 border-green-500/40'
                  : sup.trustTier === 'Watchlist'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-red-500/15 text-red-300 border-red-500/50';
              const barColor =
                sup.reliabilityScore >= 85
                  ? '#22c55e'
                  : sup.reliabilityScore >= 60
                    ? '#f59e0b'
                    : '#ef4444';
              let onTimeHtml = '';
              if (sup.onTimeRatePct === null || sup.onTimeRatePct === undefined) {
                onTimeHtml = `<span class="text-slate-400 font-medium">In Transit</span> <span class="text-[10px] text-slate-500">(${sup.totalShipments} active)</span>`;
              } else {
                const denom = sup.completedShipments || sup.totalShipments;
                const onTimeCls =
                  sup.onTimeRatePct >= 85
                    ? 'text-green-400 font-semibold'
                    : sup.onTimeRatePct >= 60
                      ? 'text-amber-300 font-semibold'
                      : 'text-red-400 font-semibold';
                onTimeHtml = `<span class="${onTimeCls}">${sup.onTimeRatePct}%</span> <span class="text-[10px] text-slate-400">(${sup.deliveredOnTime}/${denom})</span>`;
              }
              return `
                <tr class="hover:bg-slate-700/30 transition">
                  <td class="py-2.5 px-3 font-semibold text-white whitespace-nowrap">${sup.name}</td>
                  <td class="py-2.5 px-3 font-mono tabular-nums text-slate-200">${sup.totalShipments}</td>
                  <td class="py-2.5 px-3 font-mono tabular-nums">${onTimeHtml}</td>
                  <td class="py-2.5 px-3 font-mono tabular-nums ${sup.avgDelayHrs > 0 ? 'text-amber-300 font-semibold' : 'text-slate-300'}">${sup.avgDelayHrs} hrs</td>
                  <td class="py-2.5 px-3 font-mono tabular-nums ${sup.missingAnomalyCount > 0 ? 'text-red-400 font-bold' : 'text-slate-300'}">${sup.missingAnomalyCount}</td>
                  <td class="py-2.5 px-3 min-w-[160px]">
                    <div class="flex items-center gap-2">
                      <div class="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden">
                        <div class="h-full transition-all duration-300" style="width:${sup.reliabilityScore}%;background-color:${barColor};"></div>
                      </div>
                      <span class="font-mono tabular-nums font-bold text-white w-8 text-right">${sup.reliabilityScore}</span>
                    </div>
                  </td>
                  <td class="py-2.5 px-3 text-right whitespace-nowrap">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${tierCls}">${sup.trustTier}</span>
                  </td>
                </tr>
              `;
            })
            .join('')
        : '<tr><td colspan="7" class="py-6 text-center text-slate-400">No supplier records available.</td></tr>';
    },

    syncUpdateModalLockState() {
      const sel = document.getElementById('updateShipmentSelect');
      const errEl = document.getElementById('updateFormError');
      const submitBtn = document.getElementById('updateSubmitBtn');
      if (!sel || !errEl || !submitBtn) return;

      const s = DM.AppState.shipments.find((item) => item.id === sel.value);
      const isDelivered = s && s.status === 'Delivered';
      submitBtn.disabled = Boolean(isDelivered);
      if (isDelivered) {
        errEl.textContent = 'Delivered orders cannot be updated again.';
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    },

    populateUpdateModalOptions() {
      const sel = document.getElementById('updateShipmentSelect');
      if (!sel) return;
      const { shipments, nodes } = DM.AppState;
      const prev = sel.value;
      sel.innerHTML = shipments
        .map((s) => {
          const lockTag = s.status === 'Delivered' ? ' · Delivered (Locked)' : '';
          return `<option value="${s.id}">${s.id} | ${s.product || s.cargo} (${nodes[s.origin].short} → ${nodes[s.dest].short})${lockTag}</option>`;
        })
        .join('');
      if (prev && shipments.some((s) => s.id === prev)) {
        sel.value = prev;
      } else {
        const firstActive = shipments.find((s) => s.status !== 'Delivered');
        if (firstActive) sel.value = firstActive.id;
      }
      this.syncUpdateModalLockState();
    },

    openTrackingDrawer(shipmentId) {
      DM.AppState.selectedShipmentId = shipmentId;
      document.getElementById('trackingDrawer').classList.remove('hidden');
      this.renderTrackingDrawer();
      DM.Map.render();
    },

    closeTrackingDrawer() {
      DM.AppState.selectedShipmentId = null;
      document.getElementById('trackingDrawer').classList.add('hidden');
      DM.Map.render();
    },

    renderTrackingDrawer() {
      const id = DM.AppState.selectedShipmentId;
      if (!id) return;

      const s = DM.AppState.shipments.find((item) => item.id === id);
      if (!s) {
        this.closeTrackingDrawer();
        return;
      }

      const { nodes, shipments } = DM.AppState;
      const st = DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit'];
      const pct = Math.round(s.progress * 100);
      const hbAgeSec = Math.max(0, Math.round((Date.now() - (s.lastHeartbeat || Date.now())) / 1000));
      const isDone = s.status === 'Delivered';

      const drawerSelect = document.getElementById('drawerShipmentSelect');
      if (drawerSelect) {
        drawerSelect.innerHTML = shipments
          .map(
            (item) =>
              `<option value="${item.id}" ${item.id === s.id ? 'selected' : ''}>${item.id} | ${item.product || item.cargo} → ${nodes[item.dest].name}</option>`
          )
          .join('');
      }

      document.getElementById('drawerShipmentId').textContent = s.id;
      const pooledNote = Array.isArray(s.items) && s.items.length > 1
        ? ` [Pooled: ${s.items.map((it) => `${it.qtyReams} ${it.product}`).join(' + ')}]`
        : '';
      document.getElementById('drawerCargo').textContent = `${s.qty} ${s.product || s.cargo} (${s.modeLabel || 'Truck'}) · ${s.carrier}${pooledNote}`;
      document.getElementById('drawerRoute').textContent = `${nodes[s.origin].name} → ${nodes[s.dest].name} · Current city: ${s.currentCity || nodes[s.origin].name}`;
      document.getElementById('drawerStatusBadge').innerHTML = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${st.bg} ${st.text} ${st.border}">
          <span class="w-1.5 h-1.5 rounded-full" style="background-color:${st.hex};"></span>
          ${s.status}
        </span>
      `;
      document.getElementById('drawerGps').textContent = `${s.lat}, ${s.lng}`;
      document.getElementById('drawerSpeed').textContent = `${s.speedKmh} km/h`;
      document.getElementById('drawerHeading').textContent = s.heading || 'N/A';
      document.getElementById('drawerHeartbeat').innerHTML = isDone
        ? '<span class="text-green-400">Trip Complete</span>'
        : s.heartbeatLost
          ? `<span class="text-red-400 font-bold tabular-nums">TIMEOUT (${hbAgeSec}s)</span>`
          : `<span class="text-green-400 tabular-nums">Healthy (${hbAgeSec}s ago)</span>`;
      document.getElementById('drawerProgressLabel').textContent = `${pct}% · ETA ${s.eta}`;
      document.getElementById('drawerProgressBar').style.width = `${pct}%`;
      document.getElementById('drawerProgressBar').style.backgroundColor = st.hex;

      DM.Map.renderOrderTrackMap(s);

      const actionsEl = document.getElementById('drawerActions');
      actionsEl.innerHTML = isDone
        ? `<div class="text-xs text-green-400 font-semibold">Delivered orders are locked and cannot be updated again.</div>`
        : `
          <button data-drawer-action="ping" class="px-2.5 py-1.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/40 text-blue-200 text-[11px] font-semibold transition">Ping GPS</button>
          <button data-drawer-action="delay" class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-[11px] font-semibold transition">Delay</button>
          <button data-drawer-action="reroute" class="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/30 border border-purple-500/30 text-purple-300 text-[11px] font-semibold transition">Reroute</button>
          <button data-drawer-action="deliver" class="px-2.5 py-1.5 rounded-lg bg-green-500/15 hover:bg-green-500/30 border border-green-500/30 text-green-300 text-[11px] font-semibold transition">Deliver</button>
        `;

      actionsEl.querySelectorAll('[data-drawer-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof this.onShipmentAction === 'function') {
            this.onShipmentAction(s.id, btn.dataset.drawerAction);
          }
        });
      });

      const timelineEl = document.getElementById('drawerTimeline');
      const crumbs = Array.isArray(s.breadcrumbs) ? s.breadcrumbs : [];
      timelineEl.innerHTML = crumbs.length
        ? crumbs
            .map(
              (b) => `
              <div class="relative pl-4 pb-3 border-l border-slate-700 last:pb-0">
                <span class="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-blue-500"></span>
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-semibold text-white">${b.status}${b.city ? ` · ${b.city}` : ''}</span>
                  <span class="font-mono tabular-nums text-slate-400">${b.time}</span>
                </div>
                <div class="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">${Math.round(b.progress * 100)}% · ${b.lat}, ${b.lng} · ${b.speedKmh ?? 0} km/h</div>
              </div>
            `
            )
            .join('')
        : '<div class="text-xs text-slate-500">No tracking history yet.</div>';
    },

    selectBranch(branchId) {
      DM.AppState.selectedBranchId = branchId || null;
      const sel = document.getElementById('branchViewSelect');
      if (sel) sel.value = DM.AppState.selectedBranchId || '';
      this.renderBranchDashboard();
      if (branchId) {
        const dashEl = document.getElementById('branchDashboardSection');
        if (dashEl) dashEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },

    renderBranchDashboard() {
      const section = document.getElementById('branchDashboardSection');
      if (!section) return;
      const branchId = DM.AppState.selectedBranchId;
      const node = branchId ? DM.AppState.nodes[branchId] : null;
      if (!node) {
        section.classList.add('hidden');
        return;
      }
      section.classList.remove('hidden');

      const { restockItems, shipments, usageLogs, auditEvents, nodes } = DM.AppState;
      const branchRestock = (restockItems || []).filter((r) => r.branchId === branchId);
      const totalUsagePerDay = branchRestock.reduce((sum, r) => sum + Number(r.avgDailyUsage || 0), 0);
      const totalIncoming = (shipments || [])
        .filter((s) => s.dest === branchId && s.status !== 'Delivered')
        .reduce((sum, s) => sum + Number(s.qty || 0), 0);
      const daysLeft = totalUsagePerDay > 0 ? (node.stock / totalUsagePerDay).toFixed(1) : '∞';
      const capPct = Math.round((node.stock / Math.max(1, node.capacity)) * 100);

      document.getElementById('branchDashTitle').textContent = `${node.name} (${node.short})`;
      document.getElementById('branchDashMeta').textContent = `${node.role} · Status: ${node.status || 'Active'} · Lat ${node.lat}, Lng ${node.lng}`;
      document.getElementById('branchKpiStock').textContent = `${node.stock.toLocaleString()} / ${node.capacity.toLocaleString()}`;
      document.getElementById('branchKpiStockSub').textContent = `${capPct}% capacity utilized`;
      document.getElementById('branchKpiDaysLeft').textContent = daysLeft === '∞' ? 'No burn' : `${daysLeft} d`;
      document.getElementById('branchKpiUsage').textContent = `${Number(totalUsagePerDay.toFixed(1))} / day`;
      document.getElementById('branchKpiIncoming').textContent = `${totalIncoming.toLocaleString()} units`;

      const skuBody = document.getElementById('branchSkuTableBody');
      if (skuBody) {
        skuBody.innerHTML = branchRestock.length
          ? branchRestock
              .map(
                (r) => `
              <tr>
                <td class="py-2 px-3 text-white font-medium">${r.product}</td>
                <td class="py-2 px-3 font-mono text-slate-200">${r.stockOnHand}</td>
                <td class="py-2 px-3 font-mono text-slate-300">${r.avgDailyUsage}/d</td>
                <td class="py-2 px-3 font-mono text-blue-400">${r.incomingQty}</td>
                <td class="py-2 px-3 font-mono text-slate-300">${r.runOutDate}</td>
              </tr>
            `
              )
              .join('')
          : '<tr><td colspan="5" class="py-4 text-center text-slate-400">No tracked SKUs for this branch yet.</td></tr>';
      }

      const shipList = document.getElementById('branchShipmentsList');
      if (shipList) {
        const related = (shipments || []).filter((s) => s.origin === branchId || s.dest === branchId);
        shipList.innerHTML = related.length
          ? related
              .map((s) => {
                const dir = s.dest === branchId ? 'INBOUND' : 'OUTBOUND';
                const dirCls = s.dest === branchId ? 'text-green-400 bg-green-500/15 border-green-500/30' : 'text-blue-300 bg-blue-500/15 border-blue-500/30';
                return `
                  <div class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="px-1.5 py-0.5 rounded text-[9px] font-bold border ${dirCls}">${dir}</span>
                        <span class="font-mono font-bold text-white">${s.id}</span>
                        <span class="text-slate-300">${s.qty} ${s.product}</span>
                      </div>
                      <div class="text-[11px] text-slate-400 mt-0.5">${nodes[s.origin]?.name || s.origin} → ${nodes[s.dest]?.name || s.dest} · ${s.modeLabel || 'Truck'}</div>
                    </div>
                    <span class="text-[11px] font-semibold text-slate-200">${s.status}</span>
                  </div>
                `;
              })
              .join('')
          : '<div class="text-slate-400 py-3">No inbound or outbound shipments for this branch.</div>';
      }

      const usageEl = document.getElementById('branchUsageLogsList');
      if (usageEl) {
        const logs = (usageLogs || []).filter((u) => u.branchId === branchId);
        usageEl.innerHTML = logs.length
          ? logs
              .map(
                (u) => `
              <div class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 flex items-center justify-between">
                <div>
                  <span class="font-semibold text-white">${u.product}</span>
                  <span class="text-slate-400 ml-2 font-mono">${u.loggedDate}</span>
                </div>
                <span class="font-mono font-bold text-purple-300">-${u.qtyUsed} units</span>
              </div>
            `
              )
              .join('')
          : '<div class="text-slate-400 py-3">No usage logged yet for this branch.</div>';
      }

      const auditEl = document.getElementById('branchAuditLogList');
      if (auditEl) {
        const evts = (auditEvents || []).filter(
          (a) => a.branchId === branchId || (a.shipmentId && (shipments || []).some((s) => s.id === a.shipmentId && (s.origin === branchId || s.dest === branchId)))
        );
        auditEl.innerHTML = evts.length
          ? evts
              .map((a) => {
                const isOverride = a.eventType === 'override_carbon';
                const badgeCls = isOverride
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-800 text-slate-300 border-slate-600';
                return `
                  <div class="bg-slate-900 border ${isOverride ? 'border-amber-500/40' : 'border-slate-700'} rounded-lg px-3 py-2">
                    <div class="flex items-center justify-between text-[10px] mb-0.5">
                      <span class="px-1.5 py-0.5 rounded border font-semibold uppercase ${badgeCls}">${a.eventType}</span>
                      <span class="font-mono text-slate-400">${a.time || a.createdAt}</span>
                    </div>
                    <div class="text-slate-200">${a.message}</div>
                  </div>
                `;
              })
              .join('')
          : '<div class="text-slate-400 py-3">No branch audit events recorded yet.</div>';
      }
    },

    renderInventory() {
      const grid = document.getElementById('inventoryGrid');
      const activeBranch = DM.AppState.selectedBranchId;
      grid.innerHTML = Object.values(DM.AppState.nodes)
        .map((n) => {
          const pct = Math.round((n.stock / n.capacity) * 100);
          const isLow = pct < 35;
          const isSelected = activeBranch === n.id;
          const barColor = isLow ? 'bg-amber-500' : pct > 75 ? 'bg-green-500' : 'bg-blue-500';
          const borderCls = isSelected
            ? 'border-blue-500 ring-1 ring-blue-500/50'
            : isLow
              ? 'border-amber-500/50'
              : 'border-slate-700 hover:border-slate-500';
          return `
            <button type="button" data-branch-card="${n.id}" title="Open ${n.name} Dashboard" class="branch-card-btn text-left bg-slate-900 border ${borderCls} rounded-lg p-3 transition cursor-pointer">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-white">${n.id === 'central' ? 'Bengaluru WH' : n.name}</span>
                <span class="text-[10px] font-mono tabular-nums ${isLow ? 'text-amber-400 font-bold' : 'text-slate-400'}">${pct}%</span>
              </div>
              <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden mt-2">
                <div class="h-full ${barColor} transition-all duration-300" style="width:${pct}%"></div>
              </div>
              <div class="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400 mt-1.5">
                <span>${n.stock.toLocaleString()} units</span>
                <span class="font-sans">${isLow ? 'LOW STOCK' : 'Inspect →'}</span>
              </div>
            </button>
          `;
        })
        .join('');

      grid.querySelectorAll('.branch-card-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectBranch(btn.dataset.branchCard);
        });
      });
    },

    renderAll() {
      this.updateSimControls();
      this.updateKPIs();
      DM.Map.render();
      this.renderTable();
      this.renderRestock();
      this.renderSupplierScorecard();
      this.renderInventory();
      this.renderBranchDashboard();
      this.renderLogs();
      this.populateUpdateModalOptions();
      this.renderTrackingDrawer();
      this.renderSdgModal();
      this.renderCp4Preview();
      this.renderCp4Modal();
    },

    activeCheckpointView: 'all',

    setCheckpointView(view = 'all') {
      const normalized = ['all', 'cp1', 'cp2', 'cp3', 'cp4'].includes(view) ? view : 'all';
      this.activeCheckpointView = normalized;

      document.querySelectorAll('#checkpointTabBar [data-cp-tab]').forEach((btn) => {
        const isActive = btn.dataset.cpTab === normalized;
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        btn.className = isActive
          ? 'cp-tab-btn px-3 py-1 rounded-lg bg-blue-600 border border-blue-500 text-white text-xs font-semibold transition'
          : 'cp-tab-btn px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium transition';
      });

      document.querySelectorAll('main [data-checkpoint]').forEach((sec) => {
        const visible = normalized === 'all' || sec.dataset.checkpoint === normalized;
        sec.classList.toggle('hidden', !visible);
      });

      const badgeEl = document.getElementById('headerCpBadge');
      if (badgeEl) {
        const labels = {
          all: 'PATH 4 · CP3',
          cp1: 'PATH 4 · CP1',
          cp2: 'PATH 4 · CP2',
          cp3: 'PATH 4 · CP3',
          cp4: 'PATH 4 · CP4'
        };
        badgeEl.textContent = labels[normalized] || 'PATH 4 · CP3';
      }

      if ((normalized === 'all' || normalized === 'cp1') && DM.Map && typeof DM.Map.invalidateSize === 'function') {
        DM.Map.invalidateSize();
      }
    },

    flashInlineFeedback(elId, message) {
      const el = document.getElementById(elId);
      if (!el) return;
      el.textContent = `${message} (${DM.formatTime()})`;
      el.classList.remove('hidden');
      clearTimeout(el._hideTimer);
      el._hideTimer = setTimeout(() => {
        el.classList.add('hidden');
      }, 3200);
    },

    onRebalanceAlert: null,
    onApplyOptimizedRoute: null,

    renderCp4Preview() {
      const el = document.getElementById('cp4AgentSummary');
      const alertsBox = document.getElementById('cp4WarehouseAlertsBox');
      const optShipSel = document.getElementById('cp4OptimizerShipSelect');
      const optDetailsEl = document.getElementById('cp4RouteOptDetails');
      const optBtn = document.getElementById('cp4ApplyRouteBtn');
      const memoCard = document.getElementById('cp4MemoDecisionCard');
      const memoProv = document.getElementById('cp4MemoProviderBadge');

      const policies = DM.AppState.policies || (DM.DEFAULT_POLICIES || {});
      const activeId = typeof document !== 'undefined' && document.activeElement ? document.activeElement.id : '';

      const pSel = document.getElementById('cp4PolicyPriority');
      const pBud = document.getElementById('cp4PolicyMaxBudget');
      const pCap = document.getElementById('cp4PolicyCarbonCap');
      const pWd = document.getElementById('cp4PolicyWatchdog');
      const pPool = document.getElementById('cp4PolicyPool');
      const pVend = document.getElementById('cp4PolicyBackupVendor');
      const pBurn = document.getElementById('cp4PolicyAutoBurn');
      if (pSel && activeId !== 'cp4PolicyPriority') pSel.value = policies.priority || 'carbon';
      if (pBud && activeId !== 'cp4PolicyMaxBudget') pBud.value = policies.maxBudgetPerTransfer ?? 15000;
      if (pCap && activeId !== 'cp4PolicyCarbonCap') pCap.value = policies.carbonCapKg ?? 120;
      if (pWd) pWd.checked = policies.autoFlagHeartbeat !== false;
      if (pPool) pPool.checked = policies.preferPooling !== false;
      if (pVend) pVend.checked = policies.criticalVendorGuardrail !== false;
      if (pBurn) pBurn.checked = Boolean(policies.autoSimulateUsage);

      const actionNeededList = typeof DM.getActionNeededRestockItems === 'function'
        ? DM.getActionNeededRestockItems(DM.AppState.restockItems || [])
        : (DM.AppState.restockItems || []).filter((r) => Boolean(r.speedUpShipmentId) || Number(r.suggestedOrderQty || 0) > 0);

      const anomalies = (DM.AppState.shipments || []).filter(
        (s) => s.status === 'Missing Anomaly' || s.status === 'Delayed'
      ).length;
      const urgentSkus = actionNeededList.length;
      const criticalSuppliers = (DM.AppState.suppliers || []).filter(
        (sup) => sup.trustTier === 'Critical Risk'
      ).length;

      if (el) {
        el.innerHTML = `
          <button type="button" data-cp4-kpi="flagged" class="group cursor-pointer bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-red-500/60 hover:shadow-lg hover:shadow-red-950/30 rounded-lg p-2.5 text-center transition">
            <div class="text-[10px] text-slate-400">Shipments Flagged</div>
            <div class="text-base font-bold font-mono tabular-nums ${anomalies > 0 ? 'text-red-400' : 'text-green-400'} mt-0.5">${anomalies}</div>
            <div class="text-[9px] text-slate-500 opacity-75 group-hover:opacity-100 group-hover:text-blue-300 transition mt-0.5">Click for details</div>
          </button>
          <button type="button" data-cp4-kpi="restock" class="group cursor-pointer bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/60 hover:shadow-lg hover:shadow-amber-950/30 rounded-lg p-2.5 text-center transition">
            <div class="text-[10px] text-slate-400">Restock Alerts</div>
            <div class="text-base font-bold font-mono tabular-nums ${urgentSkus > 0 ? 'text-amber-300' : 'text-green-400'} mt-0.5">${urgentSkus}</div>
            <div class="text-[9px] text-slate-500 opacity-75 group-hover:opacity-100 group-hover:text-blue-300 transition mt-0.5">Click for details</div>
          </button>
          <button type="button" data-cp4-kpi="vendors" class="group cursor-pointer bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-purple-500/60 hover:shadow-lg hover:shadow-purple-950/30 rounded-lg p-2.5 text-center transition">
            <div class="text-[10px] text-slate-400">Critical Vendors</div>
            <div class="text-base font-bold font-mono tabular-nums ${criticalSuppliers > 0 ? 'text-red-400' : 'text-green-400'} mt-0.5">${criticalSuppliers}</div>
            <div class="text-[9px] text-slate-500 opacity-75 group-hover:opacity-100 group-hover:text-blue-300 transition mt-0.5">Click for details</div>
          </button>
        `;
        el.querySelectorAll('[data-cp4-kpi]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.openCp4Modal(btn.dataset.cp4Kpi);
          });
        });
      }

      if (alertsBox) {
        const invAlerts = Array.isArray(DM.AppState.inventoryAlerts) && DM.AppState.inventoryAlerts.length > 0
          ? DM.AppState.inventoryAlerts
          : typeof DM.computeInventoryAlerts === 'function'
            ? DM.computeInventoryAlerts(DM.AppState, policies)
            : [];
        alertsBox.innerHTML = invAlerts.length
          ? invAlerts
              .map((a) => {
                const plan = a.rebalancePlan;
                const planText = plan
                  ? `From <b>${plan.originName}</b> (+${plan.surplusReams} surplus) via <span class="font-mono">${plan.route.pathLabels.join('→')}</span>`
                  : '<span class="text-red-300">No source with safety surplus</span>';
                return `
                  <div class="bg-slate-800/80 border ${a.severity === 'critical' ? 'border-red-500/40' : 'border-amber-500/40'} rounded p-2 flex items-center justify-between gap-2 text-[11px]">
                    <div class="min-w-0">
                      <div class="font-semibold text-white truncate">${a.branchName} · ${a.product}</div>
                      <div class="text-[10px] text-slate-300">${a.daysUntilRunout ?? 0}d left · ${planText}</div>
                    </div>
                    ${
                      plan
                        ? `<button type="button" data-rebalance-key="${a.alertKey}" class="cp4-rebalance-btn px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-semibold transition shrink-0">Auto-Rebalance</button>`
                        : ''
                    }
                  </div>
                `;
              })
              .join('')
          : '<div class="text-[11px] text-green-400 bg-green-500/10 border border-green-500/30 rounded p-2.5 text-center font-medium">All branch SKU buffers healthy under current policies.</div>';

        alertsBox.querySelectorAll('.cp4-rebalance-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (typeof this.onRebalanceAlert === 'function') {
              this.onRebalanceAlert(btn.dataset.rebalanceKey);
            }
          });
        });
      }

      if (optShipSel && optDetailsEl && optBtn) {
        const activeShips = (DM.AppState.shipments || []).filter((s) => s.status !== 'Delivered');
        const prevVal = optShipSel.value;
        optShipSel.innerHTML = activeShips
          .map((s) => `<option value="${s.id}">${s.id} (${s.status})</option>`)
          .join('');
        if (prevVal && activeShips.some((s) => s.id === prevVal)) {
          optShipSel.value = prevVal;
        } else {
          const priorityShip = activeShips.find((s) => s.status === 'Missing Anomaly' || s.status === 'Delayed') || activeShips[0];
          if (priorityShip) optShipSel.value = priorityShip.id;
        }

        const chosen = activeShips.find((s) => s.id === optShipSel.value);
        const plan = chosen && typeof DM.optimizeRoute === 'function'
          ? DM.optimizeRoute(chosen.origin, chosen.dest, chosen.qty, DM.AppState, policies, chosen)
          : null;
        if (chosen && plan) {
          optDetailsEl.innerHTML = `
            <div class="flex justify-between"><span>Shortest Path:</span><span class="font-mono font-bold text-purple-300">${plan.pathLabels.join(' → ')}</span></div>
            <div class="flex justify-between"><span>Recommended Mode:</span><span class="text-white font-semibold">${plan.modeLabel}${plan.pooledWithId ? ` (Pool ${plan.pooledWithId})` : ''}</span></div>
            <div class="flex justify-between"><span>Distance / Cost:</span><span class="font-mono text-slate-300">${plan.distanceKm} km · ₹${plan.costInr}</span></div>
            <div class="flex justify-between"><span>Savings vs Baseline:</span><span class="font-mono font-semibold text-green-400">${plan.deltaCo2Kg >= 0 ? '+' : ''}${plan.deltaCo2Kg} kg CO₂ · ${plan.deltaEtaMins >= 0 ? '-' : '+'}${Math.abs(plan.deltaEtaMins)}m ETA</span></div>
          `;
          optBtn.disabled = false;
          optBtn.dataset.shipId = chosen.id;
        } else {
          optDetailsEl.innerHTML = '<div class="text-slate-400">No active shipment available for route optimization.</div>';
          optBtn.disabled = true;
        }
      }

      if (memoCard) {
        const dec = DM.AppState.lastMemoDecision;
        const esc = (v) =>
          String(v ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        if (dec) {
          memoCard.classList.remove('hidden');
          const isIgnored = dec.status === 'ignored' || dec.provider === 'Ignored';
          const providerLabel = isIgnored ? 'Ignored' : (dec.provider || 'Fallback (Rule-based)');
          const badgeStyleMap = {
            Gemini: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
            Groq: 'bg-purple-500/15 border-purple-500/40 text-purple-300',
            'Fallback (Rule-based)': 'bg-blue-500/15 border-blue-500/40 text-blue-300',
            Ignored: 'bg-amber-500/15 border-amber-500/40 text-amber-300'
          };
          const badgeCls = badgeStyleMap[providerLabel] || 'bg-slate-900 border-slate-700 text-slate-300';
          if (memoProv) {
            memoProv.textContent = providerLabel;
            memoProv.className = `px-2 py-0.5 rounded border text-[10px] font-mono cursor-pointer hover:brightness-125 transition ${badgeCls}`;
          }
          if (isIgnored) {
            memoCard.innerHTML = `
              <div class="flex items-center justify-between gap-2 text-[10px]">
                <span class="uppercase font-bold text-amber-300 tracking-wider">Memo Rejected · No Action Taken</span>
                <button type="button" id="cp4CardProviderBtn" title="Inspect execution latency &amp; guardrail reason" class="px-2 py-0.5 rounded border font-mono cursor-pointer hover:brightness-125 transition ${badgeCls}">${esc(providerLabel)}</button>
              </div>
              <div><span class="text-slate-400 font-semibold">status:</span> <span class="font-mono text-amber-300">ignored</span></div>
              <div><span class="text-slate-400 font-semibold">reason:</span> <span class="text-slate-200">${esc(dec.reason || DM.MEMO_IGNORE_REASON)}</span></div>
              <div class="text-[10px] text-slate-400 bg-slate-900 rounded p-1.5 border border-slate-700">Zero shipments, orders, policies, or audit logs were modified.</div>
            `;
          } else {
            const branchesHtml = (dec.affected_branches || []).length
              ? (dec.affected_branches || [])
                  .map(
                    (b) =>
                      `<button type="button" data-cp4-branch="${esc(b)}" title="Inspect ${esc(b)} snapshot &amp; focus map" class="cp4-branch-pill px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-500/20 border border-slate-700 hover:border-blue-400 font-mono text-[10px] text-blue-300 cursor-pointer transition">${esc(b)}</button>`
                  )
                  .join('')
              : '<span class="text-slate-400">none</span>';
            memoCard.innerHTML = `
              <div class="flex items-center justify-between gap-2 text-[10px]">
                <span class="uppercase font-bold text-purple-300 tracking-wider">Agent Decision JSON</span>
                <button type="button" id="cp4CardProviderBtn" title="Inspect provider latency, rule &amp; fallback trace" class="px-2 py-0.5 rounded border font-mono cursor-pointer hover:brightness-125 transition ${badgeCls}">${esc(providerLabel)}</button>
              </div>
              <div><span class="text-slate-400 font-semibold">thought:</span> <span class="text-slate-200">${esc(dec.thought)}</span></div>
              <div><span class="text-slate-400 font-semibold">action_taken:</span> <span class="text-green-300 font-semibold">${esc(dec.action_taken)}</span></div>
              <div class="flex flex-wrap items-center gap-1 pt-0.5"><span class="text-slate-400 font-semibold">affected_branches:</span> ${branchesHtml}</div>
              <button type="button" id="cp4SdgDeltaBtn" title="Inspect baseline vs post-action SDG breakdown" class="w-full text-left font-mono text-[10px] text-amber-300 bg-slate-900 hover:bg-slate-900/70 rounded p-1.5 border border-slate-700 hover:border-amber-400/60 cursor-pointer transition flex items-center justify-between gap-2">
                <span class="truncate">sdg_delta: ${esc(JSON.stringify(dec.sdg_delta || {}))}</span>
                <span class="text-[9px] text-slate-400 shrink-0">ⓘ Before / After</span>
              </button>
            `;
          }
          const provBtn = document.getElementById('cp4CardProviderBtn');
          if (provBtn) {
            provBtn.addEventListener('click', () => this.openCp4Modal('provider'));
          }
          memoCard.querySelectorAll('.cp4-branch-pill').forEach((pill) => {
            pill.addEventListener('click', () => this.openCp4Modal('branch', pill.dataset.cp4Branch));
          });
          const sdgBtn = document.getElementById('cp4SdgDeltaBtn');
          if (sdgBtn) {
            sdgBtn.addEventListener('click', () => this.openCp4Modal('sdg_delta'));
          }
        } else {
          memoCard.classList.add('hidden');
          memoCard.innerHTML = '';
        }
      }
    },

    activeCp4Modal: null,

    openCp4Modal(kind, payload = null) {
      this.activeCp4Modal = { kind, payload };
      const modal = document.getElementById('cp4DetailModal');
      if (modal) modal.classList.remove('hidden');
      this.renderCp4Modal();
    },

    closeCp4Modal() {
      this.activeCp4Modal = null;
      const modal = document.getElementById('cp4DetailModal');
      if (modal) modal.classList.add('hidden');
    },

    renderCp4Modal() {
      const stateModal = this.activeCp4Modal;
      const modal = document.getElementById('cp4DetailModal');
      if (!stateModal || !modal || modal.classList.contains('hidden')) return;

      const badgeEl = document.getElementById('cp4ModalBadge');
      const titleEl = document.getElementById('cp4ModalTitle');
      const subEl = document.getElementById('cp4ModalSubtitle');
      const bodyEl = document.getElementById('cp4ModalBody');
      if (!badgeEl || !titleEl || !subEl || !bodyEl) return;

      const esc = (v) =>
        String(v ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const { kind, payload } = stateModal;
      const nodes = DM.AppState.nodes || {};
      const policies = DM.AppState.policies || (DM.DEFAULT_POLICIES || {});
      const shipments = DM.AppState.shipments || [];
      const suppliers = DM.AppState.suppliers || [];

      if (kind === 'flagged') {
        const flagged = shipments.filter(
          (s) => s.status === 'Missing Anomaly' || s.status === 'Delayed'
        );
        badgeEl.textContent = 'Shipments Flagged';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-red-500/20 text-red-300 border-red-500/40';
        titleEl.textContent = `Flagged Shipments (${flagged.length})`;
        subEl.textContent = 'Delayed and Missing Anomaly shipments queued for route optimization';
        bodyEl.innerHTML = flagged.length
          ? flagged
              .map((s) => {
                const st = DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit'];
                const origName = nodes[s.origin]?.name || s.origin;
                const destName = nodes[s.dest]?.name || s.dest;
                const timeoutTxt = s.heartbeatLost
                  ? 'GPS Watchdog Timeout (>12s)'
                  : s.eta || 'Pending';
                return `
                  <div class="bg-slate-900 border border-slate-700 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div class="space-y-1 min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono font-bold text-white">${esc(s.id)}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.bg} ${st.text} ${st.border}">${esc(s.status)}</span>
                        <span class="text-[11px] text-slate-300">${esc(s.carrier)}</span>
                      </div>
                      <div class="text-[11px] text-slate-300">${esc(origName)} → ${esc(destName)} · <span class="text-amber-300 font-mono">${esc(timeoutTxt)}</span></div>
                    </div>
                    <button type="button" data-load-opt-id="${esc(s.id)}" class="cp4-load-opt-btn px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold transition shrink-0">
                      Reroute
                    </button>
                  </div>
                `;
              })
              .join('')
          : '<div class="bg-green-500/10 border border-green-500/30 rounded-xl p-4 text-center text-green-300 font-medium">Zero flagged or delayed shipments right now.</div>';

        bodyEl.querySelectorAll('.cp4-load-opt-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const shipId = btn.dataset.loadOptId;
            this.closeCp4Modal();
            const sel = document.getElementById('cp4OptimizerShipSelect');
            if (sel) {
              sel.value = shipId;
              this.renderCp4Preview();
              sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
              sel.focus();
            }
            this.showToast('Loaded in Optimizer', `${shipId} selected in Shortest-Path Route Optimizer.`, 'reroute');
          });
        });
        return;
      }

      if (kind === 'restock') {
        const actionItems = typeof DM.getActionNeededRestockItems === 'function'
          ? DM.getActionNeededRestockItems(DM.AppState.restockItems || [])
          : [];
        const invAlerts = typeof DM.computeInventoryAlerts === 'function'
          ? DM.computeInventoryAlerts(DM.AppState, policies)
          : [];
        const alertByKey = new Map(invAlerts.map((a) => [a.alertKey, a]));

        badgeEl.textContent = 'Restock Alerts';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-amber-500/20 text-amber-300 border-amber-500/40';
        titleEl.textContent = `Critical Restock Alerts (${actionItems.length})`;
        subEl.textContent = 'Branch × SKU items approaching run-out within Lead + Safety buffer';

        bodyEl.innerHTML = actionItems.length
          ? actionItems
              .map((item) => {
                const key = `${item.branchId}:${item.skuId || item.product}`;
                const alertObj = alertByKey.get(key);
                const plan = alertObj?.rebalancePlan || (
                  typeof DM.findSurplusSourceForBranch === 'function'
                    ? DM.findSurplusSourceForBranch(item.branchId, item.skuId, Math.max(1, item.suggestedOrderQty || 50), DM.AppState, policies)
                    : null
                );
                const daysLeft = item.daysUntilRunout != null ? `${item.daysUntilRunout}d` : '—';
                const recText = plan
                  ? `Surplus source: <strong class="text-green-300">${esc(plan.originName)}</strong> (+${plan.surplusReams} reams free · ${esc(plan.route.modeLabel)})`
                  : item.speedUpShipmentId
                    ? `Inbound <span class="font-mono text-amber-300">${esc(item.speedUpShipmentId)}</span> arriving — expedite or order +${item.suggestedOrderQty || 0}`
                    : '<span class="text-slate-400">No branch with surplus above safety buffer</span>';
                const actionBtn = plan && alertObj
                  ? `<button type="button" data-modal-rebalance="${esc(alertObj.alertKey)}" class="cp4-modal-rebalance-btn px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition shrink-0">Rebalance</button>`
                  : `<button type="button" data-modal-order-branch="${esc(item.branchId)}" data-modal-order-type="${esc(item.productType)}" data-modal-order-prod="${esc(item.product)}" data-modal-order-qty="${Math.max(25, Number(item.suggestedOrderQty || 50))}" class="cp4-modal-order-btn px-3 py-1.5 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/40 text-amber-200 text-[11px] font-semibold transition shrink-0">Order</button>`;
                return `
                  <div class="bg-slate-900 border border-slate-700 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div class="space-y-1 min-w-0">
                      <div class="font-semibold text-white">${esc(item.branchName)} · ${esc(item.product)}</div>
                      <div class="text-[11px] text-slate-300 font-mono tabular-nums">Stock on hand: <span class="text-white font-bold">${item.stockOnHand}</span> · Days left: <span class="${Number(item.daysUntilRunout) <= 2 ? 'text-red-400 font-bold' : 'text-amber-300 font-bold'}">${daysLeft}</span></div>
                      <div class="text-[11px] text-slate-300">${recText}</div>
                    </div>
                    ${actionBtn}
                  </div>
                `;
              })
              .join('')
          : '<div class="bg-green-500/10 border border-green-500/30 rounded-xl p-4 text-center text-green-300 font-medium">All branch SKU buffers are healthy.</div>';

        bodyEl.querySelectorAll('.cp4-modal-rebalance-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (typeof this.onRebalanceAlert === 'function') {
              this.onRebalanceAlert(btn.dataset.modalRebalance);
            }
          });
        });
        bodyEl.querySelectorAll('.cp4-modal-order-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.closeCp4Modal();
            if (typeof this.onPrefillOrder === 'function') {
              this.onPrefillOrder({
                dest: btn.dataset.modalOrderBranch,
                productType: btn.dataset.modalOrderType,
                product: btn.dataset.modalOrderProd,
                qty: Number(btn.dataset.modalOrderQty) || 50
              });
            }
          });
        });
        return;
      }

      if (kind === 'vendors') {
        const crit = suppliers.filter((s) => Number(s.reliabilityScore) < 60);
        const backup = typeof DM.pickRecommendedBackupVendor === 'function'
          ? DM.pickRecommendedBackupVendor(suppliers)
          : null;
        badgeEl.textContent = 'Critical Vendors';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-red-500/20 text-red-300 border-red-500/40';
        titleEl.textContent = `Critical Risk Carriers (${crit.length})`;
        subEl.textContent = 'Carriers scoring below 60/100 reliability and verified backup alternatives';

        const backupHtml = backup
          ? `<div class="bg-green-500/10 border border-green-500/30 rounded-xl p-3">
              <div class="text-[10px] font-bold uppercase tracking-wider text-green-300">Recommended Backup Vendor</div>
              <div class="text-slate-200 mt-1">
                <strong class="text-white">${esc(backup.name)}</strong> · <span class="font-mono text-green-300 font-bold">${backup.reliabilityScore}/100 (${esc(backup.trustTier)})</span>
                · ${backup.onTimeRatePct === null || backup.onTimeRatePct === undefined ? 'In Transit' : `${backup.onTimeRatePct}% on-time (${backup.deliveredOnTime}/${backup.completedShipments || backup.totalShipments})`}
              </div>
            </div>`
          : '';

        const listHtml = crit.length
          ? crit
              .map((v) => {
                const activeShip = shipments.find((s) => s.carrier === v.name && s.status !== 'Delivered');
                return `
                  <div class="bg-slate-900 border border-red-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div class="space-y-1">
                      <div class="flex items-center gap-2">
                        <span class="font-semibold text-white">${esc(v.name)}</span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/15 text-red-300 border border-red-500/40">${v.reliabilityScore}/100</span>
                      </div>
                      <div class="text-[11px] text-slate-300 font-mono tabular-nums">
                        Missing Anomalies: <span class="text-red-400 font-bold">${v.missingAnomalyCount}</span> · Delayed: <span class="text-amber-300">${v.delayedCount}</span> (${v.avgDelayHrs}h avg)
                      </div>
                    </div>
                    ${
                      activeShip
                        ? `<button type="button" data-vendor-reroute="${esc(activeShip.id)}" class="cp4-vendor-reroute-btn px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-semibold transition shrink-0">Reroute ${esc(activeShip.id)}</button>`
                        : ''
                    }
                  </div>
                `;
              })
              .join('')
          : '<div class="bg-green-500/10 border border-green-500/30 rounded-xl p-4 text-center text-green-300 font-medium">No carriers currently below 60/100 reliability.</div>';

        bodyEl.innerHTML = `${backupHtml}${listHtml}`;
        bodyEl.querySelectorAll('.cp4-vendor-reroute-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const shipId = btn.dataset.vendorReroute;
            this.closeCp4Modal();
            const sel = document.getElementById('cp4OptimizerShipSelect');
            if (sel) {
              sel.value = shipId;
              this.renderCp4Preview();
              sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            this.showToast('Loaded in Optimizer', `${shipId} ready to reroute to backup carrier.`, 'reroute');
          });
        });
        return;
      }

      if (kind === 'branch') {
        const branchId = payload;
        const node = nodes[branchId] || { id: branchId, name: branchId, stock: 0, maxCap: 5000 };
        const branchItems = (DM.AppState.restockItems || []).filter((r) => r.branchId === branchId);
        const totalStock = branchItems.reduce((sum, r) => sum + Number(r.stockOnHand || 0), 0) || Number(node.stock || 0);
        const totalBurn = Number(branchItems.reduce((sum, r) => sum + Number(r.avgDailyUsage || 0), 0).toFixed(1));
        const daysLeft = totalBurn > 0 ? Number((totalStock / totalBurn).toFixed(1)) : '—';
        const inbound = shipments.filter((s) => s.dest === branchId && s.status !== 'Delivered');

        badgeEl.textContent = 'Branch Snapshot';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-blue-500/20 text-blue-300 border-blue-500/40';
        titleEl.textContent = `${node.name}`;
        subEl.textContent = `Live inventory, burn rate, and active incoming shipments`;

        bodyEl.innerHTML = `
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Stock on Hand</div>
              <div class="text-base font-bold font-mono tabular-nums text-white mt-0.5">${totalStock}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Daily Burn Rate</div>
              <div class="text-base font-bold font-mono tabular-nums text-blue-300 mt-0.5">${totalBurn}/d</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Est. Days Left</div>
              <div class="text-base font-bold font-mono tabular-nums text-amber-300 mt-0.5">${daysLeft}${daysLeft !== '—' ? 'd' : ''}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Incoming Shipments</div>
              <div class="text-base font-bold font-mono tabular-nums text-green-400 mt-0.5">${inbound.length}</div>
            </div>
          </div>
          <div class="space-y-1.5">
            <div class="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Active Incoming Shipments</div>
            ${
              inbound.length
                ? inbound
                    .map(
                      (s) => `
                  <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <div><span class="font-mono font-bold text-white">${esc(s.id)}</span> · ${esc(s.qty)} ${esc(s.product)} from ${esc(nodes[s.origin]?.name || s.origin)}</div>
                    <span class="text-[11px] font-mono text-blue-300">${esc(s.status)} · ETA ${esc(s.eta)}</span>
                  </div>
                `
                    )
                    .join('')
                : '<div class="text-slate-400 bg-slate-900 border border-slate-700 rounded-lg p-2.5">No active incoming shipments to this branch.</div>'
            }
          </div>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" id="cp4BranchFocusMapBtn" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition">Focus on Live Map</button>
            <button type="button" id="cp4BranchOpenDashBtn" class="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-semibold transition">Open Branch Dashboard</button>
          </div>
        `;

        document.getElementById('cp4BranchFocusMapBtn')?.addEventListener('click', () => {
          this.closeCp4Modal();
          if (this.activeCheckpointView !== 'all' && this.activeCheckpointView !== 'cp1') {
            this.setCheckpointView('all');
          }
          if (DM.Map && typeof DM.Map.focusNode === 'function') {
            DM.Map.focusNode(branchId);
          }
          document.getElementById('mapPanelCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        document.getElementById('cp4BranchOpenDashBtn')?.addEventListener('click', () => {
          this.closeCp4Modal();
          this.setActiveBranchView(branchId);
        });
        return;
      }

      if (kind === 'sdg_delta') {
        const dec = DM.AppState.lastMemoDecision;
        const comp = dec?.meta?.sdgComparison;
        const currentSdg = typeof DM.computeSdgBreakdown === 'function' ? DM.computeSdgBreakdown(DM.AppState) : null;
        const before = {
          sdg9: Number((comp?.before?.sdg9 ?? currentSdg?.sdg9?.scorePct) ?? 0),
          sdg12: Number((comp?.before?.sdg12 ?? currentSdg?.sdg12?.total) ?? 0),
          sdg13: Number((comp?.before?.sdg13 ?? currentSdg?.sdg13?.totalKg) ?? 0)
        };
        const after = {
          sdg9: Number((comp?.after?.sdg9 ?? currentSdg?.sdg9?.scorePct) ?? 0),
          sdg12: Number((comp?.after?.sdg12 ?? currentSdg?.sdg12?.total) ?? 0),
          sdg13: Number((comp?.after?.sdg13 ?? currentSdg?.sdg13?.totalKg) ?? 0)
        };
        const deltaMap = dec?.sdg_delta || {};

        const diff9 = Number((after.sdg9 - before.sdg9).toFixed(1));
        const diff12 = Math.round(after.sdg12 - before.sdg12);
        const diff13 = Number((after.sdg13 - before.sdg13).toFixed(1));

        badgeEl.textContent = 'SDG Impact Delta';
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-amber-500/20 text-amber-300 border-amber-500/40';
        titleEl.textContent = 'Baseline vs. Applied Action (SDG 9 / 12 / 13)';
        subEl.textContent = dec?.action_taken || 'Agent action sustainability comparison';

        bodyEl.innerHTML = `
          <div class="border border-slate-700 rounded-xl overflow-hidden">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-900 border-b border-slate-700 text-[10px] uppercase tracking-wider text-slate-400">
                  <th class="py-2.5 px-3">Goal</th>
                  <th class="py-2.5 px-3">Baseline (Before)</th>
                  <th class="py-2.5 px-3">Applied (After)</th>
                  <th class="py-2.5 px-3 text-right">Measured Delta</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-700/60 font-mono tabular-nums">
                <tr>
                  <td class="py-2.5 px-3 font-sans font-semibold text-blue-300">SDG 9 · Resilience</td>
                  <td class="py-2.5 px-3 text-slate-300">${before.sdg9}%</td>
                  <td class="py-2.5 px-3 text-white font-bold">${after.sdg9}%</td>
                  <td class="py-2.5 px-3 text-right ${diff9 >= 0 ? 'text-green-400' : 'text-red-400'}">${diff9 >= 0 ? '+' : ''}${diff9}% (${esc(deltaMap.sdg9 || '0%')})</td>
                </tr>
                <tr>
                  <td class="py-2.5 px-3 font-sans font-semibold text-amber-300">SDG 12 · Reams Saved</td>
                  <td class="py-2.5 px-3 text-slate-300">${before.sdg12}</td>
                  <td class="py-2.5 px-3 text-white font-bold">${after.sdg12}</td>
                  <td class="py-2.5 px-3 text-right ${diff12 >= 0 ? 'text-green-400' : 'text-red-400'}">${diff12 >= 0 ? '+' : ''}${diff12} (${esc(deltaMap.sdg12 || '0 reams')})</td>
                </tr>
                <tr>
                  <td class="py-2.5 px-3 font-sans font-semibold text-green-300">SDG 13 · CO₂ Saved</td>
                  <td class="py-2.5 px-3 text-slate-300">${before.sdg13} kg</td>
                  <td class="py-2.5 px-3 text-white font-bold">${after.sdg13} kg</td>
                  <td class="py-2.5 px-3 text-right ${diff13 >= 0 ? 'text-green-400' : 'text-red-400'}">${diff13 >= 0 ? '+' : ''}${diff13} kg (${esc(deltaMap.sdg13 || '0 kg')})</td>
                </tr>
              </tbody>
            </table>
          </div>
        `;
        return;
      }

      if (kind === 'provider') {
        const dec = DM.AppState.lastMemoDecision;
        const meta = dec?.meta || {};
        const provider = dec?.provider || 'Fallback (Rule-based)';
        badgeEl.textContent = provider;
        badgeEl.className = 'px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border bg-purple-500/20 text-purple-300 border-purple-500/40';
        titleEl.textContent = 'AI Execution Telemetry & Fallback Trace';
        subEl.textContent = 'Provider resolution chain: Gemini → Groq → Fallback (Rule-based)';

        bodyEl.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Active Provider</div>
              <div class="font-mono font-bold text-white mt-0.5">${esc(provider)}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Execution Latency</div>
              <div class="font-mono font-bold text-blue-300 mt-0.5">${meta.latencyMs != null ? `${meta.latencyMs} ms` : '—'}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-2.5">
              <div class="text-[10px] text-slate-400">Matched Rule / Intent</div>
              <div class="font-mono font-semibold text-purple-300 mt-0.5 break-all">${esc(meta.matchedRule || '—')}</div>
            </div>
          </div>
          <div class="bg-slate-900 border border-slate-700 rounded-lg p-3">
            <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Routing / Fallback Reason</div>
            <div class="text-slate-200 mt-1">${esc(meta.fallbackReason || 'Executed directly by primary provider.')}</div>
          </div>
          <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 space-y-1">
            <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Execution Trace</div>
            ${(dec?.trace || []).map((t) => `<div class="font-mono text-[11px] text-slate-300">• ${esc(t)}</div>`).join('') || '<div class="text-slate-400">No trace steps recorded.</div>'}
          </div>
        `;
      }
    }
  };
})(window);
