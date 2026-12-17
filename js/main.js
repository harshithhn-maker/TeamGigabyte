// ============================================================
// Application Boot, Event Bindings & Real-Time Telemetry Wiring
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});
  const { AppState, UI, Map: NetworkMap, Telemetry } = DM;

  UI.onShipmentAction = (id, action) => {
    Telemetry.sendShipmentAction(id, action).catch((err) => {
      UI.showToast('Action Error', err.message, 'missing');
    });
  };

  NetworkMap.onOpenTracking = (shipmentId) => {
    UI.openTrackingDrawer(shipmentId);
  };

  document.getElementById('toggleSimBtn').addEventListener('click', () => {
    Telemetry.toggleSimulation().catch((err) => {
      UI.showToast('Telemetry Error', err.message, 'missing');
    });
  });

  document.getElementById('injectDisruptionBtn').addEventListener('click', () => {
    Telemetry.injectDisruption().catch((err) => {
      UI.showToast('Disruption Error', err.message, 'missing');
    });
  });

  document.getElementById('clearLogBtn').addEventListener('click', () => {
    Telemetry.clearLogs().catch((err) => {
      UI.showToast('Log Error', err.message, 'missing');
    });
  });

  document
    .getElementById('closeInspectorBtn')
    .addEventListener('click', () => NetworkMap.closeInspector());

  document
    .getElementById('closeDrawerBtn')
    .addEventListener('click', () => UI.closeTrackingDrawer());

  document.getElementById('mapModeGeoBtn').addEventListener('click', () => {
    NetworkMap.setMode('geo');
  });

  document.getElementById('mapModeSvgBtn').addEventListener('click', () => {
    NetworkMap.setMode('svg');
  });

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

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      UI.closeTrackingDrawer();
      NetworkMap.closeInspector();
    }
  });

  document.getElementById('newShipmentForm').addEventListener('submit', async (e) => {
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

    try {
      await Telemetry.dispatchShipment({ origin, dest, qty, paperType, carrier });
      closeModal();
    } catch (err) {
      formError.textContent = err.message;
      formError.classList.remove('hidden');
    }
  });

  // Initial Boot
  if (AppState.logs.length === 0) {
    AppState.addLog('Command Center initialized (Real-Time Telemetry Tracker).', 'info');
    AppState.addLog('ALERT: <strong>DM-103</strong> missing telemetry detected between Mangaluru & Hubballi.', 'missing');
    AppState.addLog('<strong>DM-102</strong> delayed en route to Kalaburagi (+45m supplier lag).', 'delay');
  }

  UI.renderFilterBar();
  UI.renderAll();

  Telemetry.connect({
    onUpdate: () => UI.renderAll(),
    onToast: (title, msg, type) => UI.showToast(title, msg, type),
    onTransportChange: () => UI.updateSimControls()
  });
})(window);
