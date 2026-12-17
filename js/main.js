// ============================================================
// Simulation Loop, Event Bindings & Modal Controller
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});
  const { AppState, UI, Map: NetworkMap } = DM;

  let simTimer = null;

  function handleShipmentAction(id, action) {
    const s = AppState.updateStatus(id, action);
    if (!s) return;

    const { nodes } = AppState;
    if (action === 'delay') {
      UI.addLog(
        `<strong>${s.id}</strong> marked <b>Delayed</b> on ${nodes[s.origin].short} → ${nodes[s.dest].short}.`,
        'delay'
      );
      UI.showToast('Shipment Delayed', `${s.id} encountered transit/supplier delay.`, 'delay');
    } else if (action === 'missing') {
      UI.addLog(
        `ALERT: <strong>${s.id}</strong> flagged as <b>Missing Anomaly</b>! Telemetry signal lost.`,
        'missing'
      );
      UI.showToast('Missing Paper Anomaly!', `${s.id} stopped reporting telemetry.`, 'missing');
    } else if (action === 'reroute') {
      UI.addLog(
        `<strong>${s.id}</strong> <b>Rerouted</b> via optimized backup corridor (+18kg CO₂ saved).`,
        'reroute'
      );
      UI.showToast('Shipment Rerouted', `${s.id} assigned to optimal alternate path.`, 'reroute');
    } else if (action === 'deliver') {
      UI.addLog(
        `<strong>${s.id}</strong> <b>Delivered</b> to ${nodes[s.dest].name} (+${s.qty} reams).`,
        'delivered'
      );
      UI.showToast('Delivery Confirmed', `${s.id} arrived at ${nodes[s.dest].name}.`, 'delivered');
    }

    UI.renderAll();
  }

  function tickSimulation() {
    const { shipments, nodes } = AppState;
    const active = shipments.filter(
      (s) => s.status !== 'Delivered' && s.status !== 'Missing Anomaly'
    );
    if (active.length === 0) return;

    active.forEach((s) => {
      const step =
        s.status === 'Delayed' ? 0.015 : s.status === 'Rerouted' ? 0.045 : 0.032;
      if (s.status === 'Scheduled') {
        s.status = 'In Transit';
        s.eta = '1h 30m';
        UI.addLog(
          `<strong>${s.id}</strong> departed ${nodes[s.origin].name} → <b>In Transit</b>.`,
          'transit'
        );
      } else {
        s.progress = Math.min(1.0, s.progress + step);
        s.lastUpdate = DM.formatTime();
        const remainingMins = Math.max(1, Math.round((1 - s.progress) * 95));
        if (s.progress >= 1.0) {
          s.status = 'Delivered';
          s.eta = 'Arrived';
          nodes[s.dest].stock = Math.min(
            nodes[s.dest].capacity,
            nodes[s.dest].stock + s.qty
          );
          AppState.unitsRebalanced += s.qty;
          UI.addLog(
            `<strong>${s.id}</strong> arrived at ${nodes[s.dest].name} (<b>Delivered</b>).`,
            'delivered'
          );
        } else {
          s.eta =
            s.status === 'Delayed'
              ? `${remainingMins + 30}m (delayed)`
              : `${remainingMins}m`;
        }
      }
    });

    UI.renderAll();
  }

  function injectDisruption() {
    const candidates = AppState.shipments.filter(
      (s) => s.status === 'In Transit' || s.status === 'Scheduled'
    );
    if (candidates.length === 0) {
      UI.showToast(
        'No Eligible Shipments',
        'Dispatch a new shipment to inject a disruption.',
        'info'
      );
      return;
    }
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const isMissing = Math.random() > 0.45;
    handleShipmentAction(target.id, isMissing ? 'missing' : 'delay');
  }

  function startSim() {
    if (simTimer) clearInterval(simTimer);
    simTimer = setInterval(tickSimulation, 2600);
    AppState.isSimRunning = true;

    document.getElementById('liveText').textContent = 'Telemetry: LIVE';
    document.getElementById('liveBadge').className =
      'flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium';
    document.getElementById('livePing').classList.remove('hidden');
    document.getElementById('liveDot').className =
      'relative inline-flex rounded-full h-2 w-2 bg-emerald-500';
    document.getElementById('pauseIcon').classList.remove('hidden');
    document.getElementById('playIcon').classList.add('hidden');
    document.getElementById('toggleSimLabel').textContent = 'Pause Sim';
  }

  function stopSim() {
    clearInterval(simTimer);
    simTimer = null;
    AppState.isSimRunning = false;

    document.getElementById('liveText').textContent = 'Telemetry: PAUSED';
    document.getElementById('liveBadge').className =
      'flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 text-xs font-medium';
    document.getElementById('livePing').classList.add('hidden');
    document.getElementById('liveDot').className =
      'relative inline-flex rounded-full h-2 w-2 bg-slate-500';
    document.getElementById('pauseIcon').classList.add('hidden');
    document.getElementById('playIcon').classList.remove('hidden');
    document.getElementById('toggleSimLabel').textContent = 'Resume Sim';
  }

  // Bind UI action callback
  UI.onShipmentAction = handleShipmentAction;

  // Header & Panel Event Bindings
  document.getElementById('toggleSimBtn').addEventListener('click', () => {
    if (AppState.isSimRunning) {
      stopSim();
      UI.addLog('Live telemetry simulation paused by operator.', 'info');
    } else {
      startSim();
      UI.addLog('Live telemetry simulation resumed.', 'info');
    }
  });

  document
    .getElementById('injectDisruptionBtn')
    .addEventListener('click', injectDisruption);

  document.getElementById('clearLogBtn').addEventListener('click', () => {
    UI.clearLogDOM();
    UI.addLog('Telemetry log cleared.', 'info');
  });

  document
    .getElementById('closeInspectorBtn')
    .addEventListener('click', () => NetworkMap.closeInspector());

  // New Shipment Modal Bindings
  const modal = document.getElementById('newShipmentModal');
  const formError = document.getElementById('formError');
  const closeModal = () => {
    modal.classList.add('hidden');
    formError.classList.add('hidden');
  };

  document
    .getElementById('openModalBtn')
    .addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('newShipmentForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const origin = document.getElementById('formOrigin').value;
    const dest = document.getElementById('formDest').value;
    const qty = parseInt(document.getElementById('formQty').value, 10) || 400;
    const paperType = document.getElementById('formPaperType').value;
    const carrier = document.getElementById('formCarrier').value;

    if (origin === dest) {
      formError.textContent = 'Origin and destination branches must be different.';
      formError.classList.remove('hidden');
      return;
    }

    const created = AppState.addShipment({ origin, dest, qty, paperType, carrier });
    const { nodes } = AppState;

    UI.addLog(
      `Dispatched <strong>${created.id}</strong> (${qty} reams ${paperType}) from ${nodes[origin].name} to ${nodes[dest].name}.`,
      'info'
    );
    UI.showToast('Shipment Dispatched', `${created.id} scheduled via ${carrier}.`, 'info');
    closeModal();
    UI.renderAll();
  });

  // Initial Boot
  UI.renderFilterBar();
  UI.renderAll();
  UI.addLog('Command Center initialized (Checkpoint 1: Real-Time Shipment Tracker).', 'info');
  UI.addLog('ALERT: <strong>DM-103</strong> missing telemetry detected between Scranton & Utica.', 'missing');
  UI.addLog('<strong>DM-102</strong> delayed en route to Nashua (+45m supplier lag).', 'delay');
  startSim();
})(window);
