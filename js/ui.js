// ============================================================
// UI Renderers: KPIs, SDG Strip, Logs, Toasts, Filters, Table, Inventory
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  const LOG_COLORS = {
    info: 'border-slate-700 bg-slate-950/60 text-slate-300',
    transit: 'border-blue-500/40 bg-blue-500/10 text-blue-200',
    delay: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    missing: 'border-rose-500/50 bg-rose-500/15 text-rose-200',
    reroute: 'border-violet-500/40 bg-violet-500/10 text-violet-200',
    delivered: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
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
    info: 'border-blue-500/50',
    delay: 'border-amber-500/60',
    missing: 'border-rose-500/70',
    delivered: 'border-emerald-500/60',
    reroute: 'border-violet-500/60'
  };

  DM.UI = {
    onShipmentAction: null,

    addLog(message, type = 'info') {
      const entry = DM.AppState.addLog(message, type);
      const eventLogEl = document.getElementById('eventLog');

      const item = document.createElement('div');
      item.className = `border-l-2 rounded-r-lg px-2.5 py-2 ${LOG_COLORS[type] || LOG_COLORS.info}`;
      item.innerHTML = `
        <div class="flex items-center justify-between text-[10px] opacity-75 mb-0.5">
          <span class="font-bold tracking-wider">${LOG_BADGES[type] || 'SYS'}</span>
          <span class="font-mono">${entry.timestamp}</span>
        </div>
        <div class="leading-snug">${entry.message}</div>
      `;
      eventLogEl.prepend(item);

      while (eventLogEl.children.length > 40) {
        eventLogEl.removeChild(eventLogEl.lastChild);
      }
    },

    clearLogDOM() {
      DM.AppState.clearLogs();
      document.getElementById('eventLog').innerHTML = '';
    },

    showToast(title, message, type = 'info') {
      const container = document.getElementById('toastContainer');
      const toast = document.createElement('div');
      toast.className = `toast-enter pointer-events-auto bg-slate-900 border ${TOAST_BORDERS[type] || TOAST_BORDERS.info} rounded-xl p-3 shadow-2xl text-xs`;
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

    updateKPIs() {
      const { shipments, unitsRebalanced, co2SavedKg } = DM.AppState;
      const active = shipments.filter((s) => s.status !== 'Delivered').length;
      const inTransit = shipments.filter(
        (s) => s.status === 'In Transit' || s.status === 'Rerouted'
      ).length;
      const delayed = shipments.filter((s) => s.status === 'Delayed').length;
      const missing = shipments.filter((s) => s.status === 'Missing Anomaly').length;
      const delivered = shipments.filter((s) => s.status === 'Delivered').length;

      document.getElementById('kpiActive').textContent = active;
      document.getElementById('kpiInTransit').textContent = inTransit;
      document.getElementById('kpiDelayed').textContent = delayed;
      document.getElementById('kpiMissing').textContent = missing;
      document.getElementById('kpiDelivered').textContent = delivered;

      const total = shipments.length || 1;
      const resilience = Math.max(
        40,
        Math.round(((total - missing * 0.8 - delayed * 0.25) / total) * 100)
      );
      document.getElementById('sdg9Val').textContent = `${resilience}%`;
      document.getElementById('sdg12Val').textContent = unitsRebalanced.toLocaleString();
      document.getElementById('sdg13Val').textContent = `${co2SavedKg} kg`;
    },

    renderFilterBar() {
      const bar = document.getElementById('filterBar');
      bar.innerHTML = DM.STATUS_LIST.map((st) => {
        const active = DM.AppState.filter === st;
        return `<button data-filter="${st}" class="filter-btn px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
          active
            ? 'bg-blue-600 border-blue-500 text-white'
            : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700'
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
      const filtered =
        filter === 'All' ? shipments : shipments.filter((s) => s.status === filter);

      if (filtered.length === 0) {
        tbody.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
      }
      emptyState.classList.add('hidden');

      tbody.innerHTML = filtered
        .map((s) => {
          const st = DM.STATUS_STYLES[s.status] || DM.STATUS_STYLES['In Transit'];
          const pct = Math.round(s.progress * 100);
          const isDone = s.status === 'Delivered';

          return `
            <tr class="hover:bg-slate-800/40 transition">
              <td class="py-3 px-4 font-mono font-bold text-white whitespace-nowrap">${s.id}</td>
              <td class="py-3 px-4 text-slate-200 whitespace-nowrap">${s.cargo}</td>
              <td class="py-3 px-4 whitespace-nowrap">
                <span class="text-slate-300">${nodes[s.origin].name}</span>
                <span class="text-slate-500 mx-1">→</span>
                <span class="text-white font-medium">${nodes[s.dest].name}</span>
              </td>
              <td class="py-3 px-4 text-slate-300 whitespace-nowrap">${s.carrier}</td>
              <td class="py-3 px-4 min-w-[140px]">
                <div class="flex items-center justify-between text-[11px] mb-1">
                  <span class="text-slate-300 font-medium">${pct}%</span>
                  <span class="${s.status === 'Missing Anomaly' ? 'text-rose-400 font-semibold' : 'text-slate-400'}">${s.eta}</span>
                </div>
                <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full transition-all duration-300" style="width:${pct}%; background-color:${st.hex};"></div>
                </div>
              </td>
              <td class="py-3 px-4 whitespace-nowrap">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${st.bg} ${st.text} ${st.border}">
                  <span class="w-1.5 h-1.5 rounded-full" style="background-color:${st.hex};"></span>
                  ${s.status}
                </span>
              </td>
              <td class="py-3 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">${s.lastUpdate}</td>
              <td class="py-3 px-4 text-right whitespace-nowrap">
                <div class="inline-flex items-center gap-1">
                  ${
                    !isDone
                      ? `
                    <button data-action="delay" data-id="${s.id}" title="Mark Delayed" class="action-btn px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-[10px] font-semibold transition">Delay</button>
                    <button data-action="missing" data-id="${s.id}" title="Flag Missing Anomaly" class="action-btn px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[10px] font-semibold transition">Missing</button>
                    <button data-action="reroute" data-id="${s.id}" title="Reroute Shipment" class="action-btn px-2 py-1 rounded bg-violet-500/15 hover:bg-violet-500/30 border border-violet-500/30 text-violet-300 text-[10px] font-semibold transition">Reroute</button>
                    <button data-action="deliver" data-id="${s.id}" title="Mark Delivered" class="action-btn px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold transition">Deliver</button>
                  `
                      : `<span class="text-[11px] text-emerald-400 font-medium">Verified ✓</span>`
                  }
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
    },

    renderInventory() {
      const grid = document.getElementById('inventoryGrid');
      grid.innerHTML = Object.values(DM.AppState.nodes)
        .map((n) => {
          const pct = Math.round((n.stock / n.capacity) * 100);
          const isLow = pct < 35;
          const barColor = isLow ? 'bg-amber-400' : pct > 75 ? 'bg-emerald-400' : 'bg-blue-500';
          return `
            <div class="bg-slate-950/70 border ${isLow ? 'border-amber-500/40' : 'border-slate-800'} rounded-lg p-3">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-white">${n.name === 'Central Warehouse' ? 'Central WH' : n.name}</span>
                <span class="text-[10px] font-mono ${isLow ? 'text-amber-400 font-bold' : 'text-slate-400'}">${pct}%</span>
              </div>
              <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden mt-2">
                <div class="h-full ${barColor} transition-all duration-300" style="width:${pct}%"></div>
              </div>
              <div class="flex items-center justify-between text-[10px] text-slate-400 mt-1.5">
                <span>${n.stock.toLocaleString()} rm</span>
                <span>${isLow ? 'LOW STOCK' : 'OK'}</span>
              </div>
            </div>
          `;
        })
        .join('');
    },

    renderAll() {
      this.updateKPIs();
      DM.Map.render();
      this.renderTable();
      this.renderInventory();
    }
  };
})(window);
